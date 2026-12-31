// Dart Live – gemeinsamer Kern: läuft im Server (Node) und im Handy (Browser/App ohne Server)
// storage: { load(name) -> Objekt|null, save(name, obj) }
'use strict';
const TN = require('./tournament');

// Erweiterungen: name -> { empty(), act(daten, anfrage, ctx) }
const EXT = {};

function createCore(storage) {
  const BOARDS = 5;

  function emptyState() {
    const boards = {};
    for (let i = 1; i <= BOARDS; i++) boards[i] = { status: 'idle' };
    return { v: 1, boards: boards, names: [] };
  }

  let state = emptyState();
  const s = storage.load('live');
  if (s && s.boards) { state = s; for (let i = 1; i <= BOARDS; i++) if (!state.boards[i]) state.boards[i] = { status: 'idle' }; if (!Array.isArray(state.names)) state.names = []; }
  if (!Array.isArray(state.roster)) state.roster = [];
  // Spielerliste mit Vor-, Nachname und Spitzname (am Tablet wird der Spitzname angezeigt)
  if (!Array.isArray(state.people)) state.people = state.roster.map(function (n, i) { return { id: 'p' + i, nick: n, first: '', last: '' }; });
  if (!Array.isArray(state.recent)) state.recent = state.names.filter(function (n) { return state.roster.indexOf(n) < 0; }).slice(0, 40);
  let archive = storage.load('matches'); if (!Array.isArray(archive)) archive = [];
  let results = storage.load('results'); if (!Array.isArray(results)) results = [];
  mergeNames(); // Gäste und Vereinsspieler sofort in der Auswahl
  // Weitere Daten (Getränke, Anmeldelisten, Vereinsliga …) in einem gemeinsamen Speicher
  let extra = storage.load('extra'); if (!extra || typeof extra !== 'object' || Array.isArray(extra)) extra = {};
  // Spielerfotos: { Spieler-ID: 'data:image/jpeg;base64,…' } – eigene Datei, nur auf dem Pi
  let photos = storage.load('photos'); if (!photos || typeof photos !== 'object' || Array.isArray(photos)) photos = {};

  const listeners = [];
  function save() { storage.save('live', state); }
  function saveArchive() { storage.save('matches', archive); }
  function saveResults() { storage.save('results', results); }
  function saveExtra() { storage.save('extra', extra); }
  function savePhotos() { storage.save('photos', photos); state.photoV = (state.photoV || 0) + 1; }

  function backup() {
    const live = JSON.parse(JSON.stringify(state));
    delete live.standings; delete live.upcoming; delete live.leagueScore; delete live.blindTable; delete live.podium; delete live.tbest;
    return { app: 'Dart Live', format: 1, date: new Date().toISOString(), live: live, matches: archive, results: results, extra: extra, photos: photos };
  }
  function restore(b) {
    if (!b || b.app !== 'Dart Live' || !b.live || !b.live.boards) throw new Error('Das ist keine Dart-Live-Sicherung');
    const v = state.v, oldRoster = state.roster || [];
    state = b.live; state.v = Math.max(v, state.v || 0);
    if (!Array.isArray(state.roster) || !state.roster.length) state.roster = oldRoster; // ältere Sicherung ohne Spielerliste: Liste behalten
    if (!Array.isArray(state.people) || !state.people.length) state.people = state.roster.map(function (n, i) { return { id: 'p' + i, nick: n, first: '', last: '' }; });
    state.rosterInit = 1;
    if (!Array.isArray(state.names)) state.names = [];
    if (!Array.isArray(state.roster)) state.roster = [];
    if (!Array.isArray(state.recent)) state.recent = state.names.slice(0, 40);
    mergeNames();
    for (let i = 1; i <= BOARDS; i++) if (!state.boards[i]) state.boards[i] = { status: 'idle' };
    archive = Array.isArray(b.matches) ? b.matches : [];
    results = Array.isArray(b.results) ? b.results : [];
    extra = b.extra && typeof b.extra === 'object' ? b.extra : {};
    if (b.photos && typeof b.photos === 'object' && !Array.isArray(b.photos)) photos = b.photos; // ältere Sicherung ohne Fotos: Fotos behalten
    saveArchive(); saveResults(); saveExtra(); savePhotos();
  }

  // Tabellen fürs Turnier mitschicken (berechnet, nicht gespeichert)
  function decorate() {
    const T = state.tournament;
    drawWatch(T);
    delete state.tdraw;
    if (T && T.show && Date.now() - T.show.at < 30 * 60 * 1000) { try { state.tdraw = buildDraw(T); } catch (e) { /* Auslosung ist nur Anzeige */ } }
    delete state.leagueScore;
    delete state.blindTable;
    delete state.podium;
    delete state.upcoming;
    delete state.tbest;
    if (T && T.status !== 'setup' && T.status !== 'done') { try { state.upcoming = TN.upcoming(T, 6); } catch (e) { /* Vorschau ist nur Anzeige */ } }
    if (T && T.type === 'league') { delete state.standings; state.leagueScore = TN.leagueScore(T); return; }
    if (T && T.type === 'blind') { delete state.standings; state.blindTable = TN.blindStandings(T); return; }
    if (!T || T.status === 'setup') { delete state.standings; return; }
    const q = {};
    try { TN.qualifiers(T).forEach(function (x) { q[x.name] = 1; }); } catch (e) { /* noch keine Ergebnisse */ }
    state.standings = {};
    T.groups.forEach(function (g) { state.standings[g.name] = TN.standings(T, g.name).map(function (r) { r.q = !!q[r.name]; return r; }); });
    const pod = TN.podium(T);
    if (pod) { state.podium = pod; state.tbest = tournamentBest(T); }
  }
  /* ---------- Auslosung am Fernseher ----------
     Beim Start der Gruppenphase und beim Erstellen der K.-o.-Runde wird T.show gesetzt; der Turnier-Fernseher
     zeigt dann die Auslosung Schritt für Schritt (Zeitpunkt über state.now, damit Uhren nicht stimmen müssen). */
  function drawWatch(T) {
    if (!T || T.type === 'league' || T.type === 'blind' || (T.cfg && T.cfg.mode === 'liga')) return;
    const prev = T.seenStatus;
    if (prev === T.status) return;
    if (prev !== undefined) {
      if (T.status === 'groups' && prev === 'setup') T.show = { id: Date.now().toString(36), kind: 'groups', at: Date.now() };
      else if (T.status === 'ko' && (prev === 'setup' || prev === 'groups')) T.show = { id: Date.now().toString(36), kind: 'ko', at: Date.now() };
    }
    T.seenStatus = T.status;
  }
  function playerAvgs() {
    const per = {};
    archive.forEach(function (a) {
      if (a.doubles || !a.players) return;
      a.players.forEach(function (p) {
        const k = String(p.name || '').toLowerCase(), x = per[k] || (per[k] = { s: 0, d: 0 });
        x.s += p.sum || 0; x.d += p.darts || (p.visits || 0) * 3;
      });
    });
    return per;
  }
  function buildDraw(T) {
    const per = playerAvgs();
    const av = function (n) { const x = per[String(n || '').toLowerCase()]; return x && x.d >= 9 ? Math.round(x.s / x.d * 300) / 100 : null; };
    const D = { id: T.show.id, kind: T.show.kind, at: T.show.at, name: T.name, steps: [] };
    if (T.show.kind === 'groups') {
      D.sub = 'Gruppenphase';
      D.groups = T.groups.map(function (g) { return g.name; });
      let max = 0; T.groups.forEach(function (g) { if (g.players.length > max) max = g.players.length; });
      for (let r = 0; r < max; r++) T.groups.forEach(function (g) {
        const p = g.players[r]; if (!p) return;
        D.steps.push({ p: p, g: g.name, i: (T.seeds || []).indexOf(p) >= 0 ? 'Gesetzt' : '', avg: av(p) });
      });
      return D;
    }
    const size = T.cfg.koSize, ks = {};
    (T.koSeeds || []).forEach(function (x) { ks[x.name] = x; });
    const info = function (n) {
      const x = ks[n]; if (!n) return '';
      if (x && x.group) return x.rank + '. Gruppe ' + x.group;
      return (T.seeds || []).indexOf(n) >= 0 ? 'Gesetzt' : '';
    };
    const r1 = T.matches.filter(function (m) { return (m.phase === 'ko' && m.koRound === size) || (m.phase === 'dko' && m.br === 'W' && m.rnd === 1); })
      .sort(function (a, b) { return a.slot - b.slot; });
    D.sub = r1.length ? (r1[0].phase === 'dko' ? 'Gewinnerrunde 1' : String(r1[0].label || '').replace(/ \d+$/, '')) : 'K.-o.-Runde';
    r1.forEach(function (m) {
      if (!m.p1 && !m.p2) return;
      D.steps.push({ a: m.p1, b: m.p2, ia: info(m.p1), ib: info(m.p2), aa: av(m.p1), ab: av(m.p2), bye: !!m.bye });
    });
    return D;
  }

  // Bestwerte eines beendeten Turniers für die Siegerehrung (aus den an den Tablets gespielten Spielen)
  function tournamentBest(T) {
    const ids = {}, per = {}, best = {};
    T.matches.forEach(function (m) {
      ids[m.id] = 1;
      if (m.status !== 'done' || m.bye || !m.legs) return;
      [m.p1, m.p2].forEach(function (n) { if (!n) return; const x = per[n] || (per[n] = { played: 0, won: 0, sum: 0, darts: 0 }); x.played++; if (m.winner === n) x.won++; });
    });
    archive.forEach(function (a) {
      if (!a.tmatch || !ids[a.tmatch] || !a.players) return;
      a.players.forEach(function (p) {
        const x = per[p.name] || (per[p.name] = { played: 0, won: 0, sum: 0, darts: 0 });
        x.sum += p.sum || 0; x.darts += p.darts || 0; x.c180 = (x.c180 || 0) + (p.c180 || 0);
        if ((p.hf || 0) > (x.hf || 0)) x.hf = p.hf;
        if (p.bl && (!x.bl || p.bl < x.bl)) x.bl = p.bl;
      });
    });
    Object.keys(per).forEach(function (n) {
      const x = per[n];
      x.avg = x.darts >= 9 ? Math.round(x.sum / x.darts * 300) / 100 : 0;
      if (x.avg && (!best.avg || x.avg > best.avg.v)) best.avg = { v: x.avg, by: n };
      if (x.hf && (!best.hf || x.hf > best.hf.v)) best.hf = { v: x.hf, by: n };
      if (x.c180 && (!best.c180 || x.c180 > best.c180.v)) best.c180 = { v: x.c180, by: n };
      if (x.bl && (!best.bl || x.bl < best.bl.v)) best.bl = { v: x.bl, by: n };
      delete x.sum; delete x.darts;
    });
    return { best: best, per: per };
  }

  function changed() {
    state.v++;
    state.now = Date.now();
    decorate();
    listeners.slice().forEach(function (fn) { try { fn(state); } catch (e) { /* egal */ } });
  }

  /* ---------- Turnier-Archiv: beendete Turniere bleiben erhalten ---------- */
  function archiveEntry(T) {
    const ids = {};
    const matches = T.matches.map(function (m) {
      ids[m.id] = 1;
      const c = Object.assign({}, m);
      delete c.board; delete c.live; delete c.assigned; delete c.order;
      return c;
    });
    // Werte von den Tablets (Average, 180er, Highfinish), soweit dort gespielt wurde
    const st = {};
    archive.forEach(function (a) {
      if (!a.tmatch || !ids[a.tmatch] || !a.players) return;
      a.players.forEach(function (p) {
        const s = st[p.name] || (st[p.name] = { name: p.name, sum: 0, darts: 0, c180: 0, c140: 0, c100: 0, hf: 0, legs: 0 });
        s.sum += p.sum || 0; s.darts += p.darts || 0; s.c180 += p.c180 || 0; s.c140 += p.c140 || 0; s.c100 += p.c100 || 0; s.legs += p.legs || 0;
        if ((p.hf || 0) > s.hf) s.hf = p.hf;
      });
    });
    const stats = Object.keys(st).map(function (k) { const s = st[k]; s.avg = s.darts ? Math.round(s.sum / s.darts * 300) / 100 : 0; return s; })
      .sort(function (a, b) { return b.avg - a.avg; });
    const standings = {};
    (T.groups || []).forEach(function (g) { standings[g.name] = TN.standings(T, g.name); });
    return {
      id: T.id, name: T.name, created: T.created, finished: new Date().toISOString(), cfg: T.cfg, players: T.players,
      groups: T.groups, koSeeds: T.koSeeds || null, champion: T.champion, podium: TN.podium(T), standings: standings, matches: matches, stats: stats
    };
  }
  function syncArchive() {
    const T = state.tournament;
    if (!T || T.type || !T.id) return;
    if (!extra.archiv || !Array.isArray(extra.archiv.list)) extra.archiv = { list: [] };
    const list = extra.archiv.list, i = list.findIndex(function (e) { return e.id === T.id; });
    if (T.status === 'done') {
      const e = archiveEntry(T);
      if (i >= 0) { e.finished = list[i].finished; list[i] = e; } else list.unshift(e);
      if (list.length > 200) list.length = 200;
      saveExtra();
    } else if (i >= 0) {
      // Turnier wurde wieder geöffnet (Rückgängig/Korrektur) – kommt nach dem neuen Ende wieder ins Archiv
      list.splice(i, 1); saveExtra();
    }
  }

  function cleanName(n) { return String(n || '').replace(/[<>]/g, '').trim().slice(0, 24); }

  function archiveBoard(n, b) {
    if (!b || !b.mid || !Array.isArray(b.players) || b.players.length !== 2) return;
    const i = archive.findIndex(function (a) { return a.mid === b.mid; });
    if (b.status === 'done') {
      const rec = {
        mid: b.mid, date: new Date().toISOString(), started: b.started || null, board: n, start: b.start, legsToWin: b.legsToWin, setsToWin: b.setsToWin || undefined, doubleOut: b.doubleOut,
        winner: b.winner, tmatch: b.tmatch || null, tlabel: b.tlabel || null, league: b.league || null, doubles: !!b.doubles,
        handicap: !!b.handicap,
        players: b.players.map(function (p) { return { name: p.name, start: p.start || b.start, legs: b.setsToWin ? (p.lt || 0) : p.legs, sets: b.setsToWin ? p.sets || 0 : undefined, sum: p.sum || 0, darts: p.darts || 0, visits: p.visits || 0, c100: p.c100 || 0, c140: p.c140 || 0, c180: p.c180 || 0, hf: p.hf || 0, bl: p.bl || 0, f9s: p.f9s || 0, f9n: p.f9n || 0,
          // ab Version 30.12.2026: jede Aufnahme (Punkte), Darts je gewonnenem Leg, Doppelquote
          vs: Array.isArray(p.vs) ? p.vs.slice(0, 400) : undefined, lg: Array.isArray(p.lg) ? p.lg.slice(0, 40) : undefined,
          dq: b.dq ? true : undefined, dd: b.dq ? p.dd || 0 : undefined, dco: b.dq ? p.dco || 0 : undefined, db: b.dq && p.db ? p.db : undefined }; })
      };
      if (i >= 0) archive[i] = rec; else archive.push(rec);
      saveArchive();
    } else if (b.status === 'play' && i >= 0) {
      archive.splice(i, 1); saveArchive(); // Rückgängig nach Spielende
    }
  }

  function ok(json) { return { code: 200, json: json }; }
  function bad(msg) { return { code: 400, json: { error: msg } }; }
  function parse(txt) { try { return JSON.parse(txt); } catch (e) { return undefined; } }

  // Bearbeitet eine API-Anfrage (ohne /api/wait – das Warten regelt der Aufrufer)
  // Namensvorschläge: zuletzt gespielte zuerst, dann alle Vereinsspieler (alphabetisch)
  function mergeNames() {
    const GUESTS = ['Gast 1', 'Gast 2', 'Gast 3', 'Gast 4'];
    const seen = {}, out = [];
    function add(n) { if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); } }
    (state.recent || []).slice(0, 40).forEach(add);
    (state.roster || []).slice().sort(function (a, b) { return a.localeCompare(b, 'de'); }).forEach(add);
    GUESTS.forEach(add); // Gäste stehen immer zur Auswahl
    state.names = out;
  }

  function handle(method, p, body) {
    if (method === 'GET' && (p === '/api/state' || p === '/api/wait')) { state.now = Date.now(); return ok(state); }

    let m = p.match(/^\/api\/board\/([1-5])$/);
    if (m && (method === 'PUT' || method === 'POST')) {
      const b = parse(body);
      if (!b || typeof b !== 'object' || Array.isArray(b)) return bad('Ungültige Daten');
      if (b.players && Array.isArray(b.players)) {
        b.players.forEach(function (pl) {
          pl.name = cleanName(pl.name);
          if ((b.status === 'play' || b.status === 'training') && pl.name && pl.name.indexOf(' / ') < 0) {
            state.recent = [pl.name].concat(state.recent.filter(function (n) { return n.toLowerCase() !== pl.name.toLowerCase(); })).slice(0, 40);
            mergeNames();
          }
        });
      }
      state.boards[m[1]] = b;
      archiveBoard(Number(m[1]), b);
      if (state.tournament) {
        try { TN.onBoard(state.tournament, Number(m[1]), b); TN.schedule(state.tournament, state.boards); syncArchive(); }
        catch (e) { /* Turnierfehler nicht an das Tablet melden */ }
      }
      let extChanged = false;
      Object.keys(EXT).forEach(function (k) {
        if (EXT[k].onBoard && extra[k]) { try { EXT[k].onBoard(extra[k], Number(m[1]), b); extChanged = true; } catch (e) { /* egal */ } }
      });
      if (extChanged) saveExtra();
      changed(); save();
      return ok({ ok: true, v: state.v });
    }

    if (method === 'POST' && p === '/api/turnier') {
      const q = parse(body);
      if (!q) return bad('Ungültige Daten');
      const T = state.tournament;
      try {
        switch (q.action) {
          case 'create': state.tournament = TN.create(q); break;
          case 'league': state.tournament = TN.createLeague(q); TN.schedule(state.tournament, state.boards); break;
          case 'blind': state.tournament = TN.createBlind(q); TN.schedule(state.tournament, state.boards); break;
          case 'delete': state.tournament = null; break;
          default:
            if (!T) throw new Error('Kein Turnier angelegt');
            if (q.action === 'draw') { if (T.status !== 'setup') throw new Error('Turnier läuft bereits'); TN.draw(T); }
            else if (q.action === 'move') TN.movePlayer(T, q.player, q.group);
            else if (q.action === 'start') { TN.start(T); TN.schedule(T, state.boards); }
            else if (q.action === 'result') { const u = TN.snapshot(T, q.id); TN.setResult(T, q.id, q.legs); T.lastAct = u; }
            else if (q.action === 'reset') { const u = TN.snapshot(T, q.id); TN.resetMatch(T, q.id); T.lastAct = u && u.legs ? u : null; }
            else if (q.action === 'undo') TN.undo(T);
            else if (q.action === 'assign') TN.assign(T, q.id, q.board);
            else if (q.action === 'unassign') TN.unassign(T, q.id);
            else if (q.action === 'boards') { T.cfg.boards = (q.boards || []).map(Number).filter(function (n) { return n >= 1 && n <= 5; }); TN.schedule(T, state.boards); }
            else if (q.action === 'schedule') TN.schedule(T, state.boards);
            else if (q.action === 'doubles') { TN.setDoubles(T, q.no, q.hp, q.gp); TN.schedule(T, state.boards); }
            else if (q.action === 'sub') { TN.substitute(T, q.team, q.slot, q.name, q.nr, q.fromNo); TN.schedule(T, state.boards); }
            else if (q.action === 'show') {
              if (T.status !== 'groups' && T.status !== 'ko') throw new Error('Die Auslosung kann erst nach dem Start gezeigt werden');
              if (T.type === 'league' || T.type === 'blind' || T.cfg.mode === 'liga') throw new Error('Bei diesem Turnier gibt es keine Auslosung');
              T.show = q.stop ? null : { id: Date.now().toString(36), kind: T.status === 'groups' ? 'groups' : 'ko', at: Date.now() };
            }
            else if (q.action === 'notes') { T.notes = String(q.notes || '').slice(0, 2000); }
            else throw new Error('Unbekannte Aktion');
        }
      } catch (e) { return bad(e.message); }
      try { syncArchive(); } catch (e) { /* Archiv ist Nebensache */ }
      changed(); save();
      return ok({ ok: true, tournament: state.tournament });
    }

    if (method === 'GET' && p === '/api/matches') return ok({ matches: archive });
    m = p.match(/^\/api\/matches\/([a-z0-9]+)$/);
    if (m && method === 'DELETE') { const id = m[1]; archive = archive.filter(function (a) { return a.mid !== id; }); saveArchive(); changed(); save(); return ok({ ok: true }); }

    if (method === 'GET' && p === '/api/results') return ok({ results: results });
    if (method === 'POST' && p === '/api/results') {
      let list = parse(body);
      if (list === undefined) return bad('Ungültige Daten');
      if (!Array.isArray(list)) list = [list];
      const now = new Date().toISOString(), ids = [];
      list.slice(0, 10).forEach(function (r) {
        if (!r || typeof r !== 'object') return;
        const name = cleanName(r.name), game = String(r.game || '').slice(0, 20), score = Number(r.score);
        if (!name || !game || !isFinite(score)) return;
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        ids.push(id);
        const rec = { id: id, name: name, game: game, variant: String(r.variant || '').slice(0, 40), score: score, detail: String(r.detail || '').slice(0, 120), date: now };
        if (/^\d{4}-W\d{2}$/.test(String(r.ch || ''))) rec.ch = String(r.ch); // Wochen-Challenge
        if (r.plan) rec.plan = String(r.plan).slice(0, 20); // Training des Tages
        results.push(rec);
      });
      if (results.length > 5000) results = results.slice(-5000);
      saveResults(); changed(); save();
      return ok({ ok: true, ids: ids });
    }
    m = p.match(/^\/api\/results\/([a-z0-9]+)$/);
    if (m && method === 'DELETE') { const id = m[1]; results = results.filter(function (r) { return r.id !== id; }); saveResults(); changed(); save(); return ok({ ok: true }); }

    if (method === 'GET' && p === '/api/backup') return ok(backup());
    if (method === 'POST' && p === '/api/restore') {
      const b = parse(body);
      try { restore(b); } catch (e) { return bad(e.message); }
      changed(); save();
      return ok({ ok: true, matches: archive.length, results: results.length });
    }

    // Weitere Module (Getränke, Termine, Vereinsliga, Blind-Doppel) melden sich hier an
    m = p.match(/^\/api\/x\/([a-z]+)$/);
    if (m && EXT[m[1]]) {
      if (method === 'GET') return ok(extra[m[1]] || EXT[m[1]].empty());
      const q = parse(body);
      if (!q) return bad('Ungültige Daten');
      const cur = extra[m[1]] || EXT[m[1]].empty();
      let out;
      try { out = EXT[m[1]].act(cur, q, { state: state, archive: archive, TN: TN }); } catch (e) { return bad(e.message); }
      extra[m[1]] = cur; saveExtra(); changed(); save();
      return ok(out || { ok: true, data: cur });
    }

    if (method === 'DELETE' && p === '/api/names') { state.recent = []; mergeNames(); changed(); save(); return ok({ ok: true }); }

    // Namen zusammenführen: alte Schreibweise (z. B. „Philipp“) in allen Spielen und Trainings umbenennen
    if (method === 'POST' && p === '/api/rename') {
      const q = parse(body) || {};
      const from = cleanName(q.from), to = cleanName(q.to);
      if (!from || !to) return bad('Bitte alten und neuen Namen angeben');
      const rr = renameAll(from, to);
      mergeNames(); saveArchive(); saveResults(); changed(); save();
      return ok({ ok: true, matches: rr.matches, results: rr.results });
    }

    // Spielerfotos: alle auf einmal (nach Spieler-ID; die Zuordnung zum Spitznamen steht in state.people)
    if (method === 'GET' && p === '/api/photos') return ok({ v: state.photoV || 0, byId: photos });
    if (method === 'PUT' && p === '/api/photo') {
      const q = parse(body) || {};
      const id = String(q.id || '');
      if (!(state.people || []).some(function (x) { return x.id === id; })) return bad('Spieler nicht gefunden – bitte die Spielerliste zuerst speichern');
      if (!q.data) delete photos[id];
      else {
        const d = String(q.data);
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(d)) return bad('Ungültiges Bild');
        if (d.length > 400000) return bad('Das Bild ist zu groß');
        photos[id] = d;
      }
      savePhotos(); changed(); save();
      return ok({ ok: true, v: state.photoV });
    }

    // Vereins-Spielerliste: erscheint überall als Namensvorschlag (am Tablet der Spitzname)
    if (method === 'PUT' && p === '/api/roster') {
      const q = parse(body);
      if (!q || (!Array.isArray(q.names) && !Array.isArray(q.people))) return bad('Ungültige Daten');
      // Neue Form: [{ id, first, last, nick }] – ältere Form: { names: [...] }
      const inp = Array.isArray(q.people) ? q.people : q.names.map(function (n) { return { nick: n }; });
      const seen = {}, list = [], dup = [];
      inp.slice(0, 200).forEach(function (x, i) {
        x = x || {};
        const first = String(x.first || '').replace(/[<>]/g, '').trim().slice(0, 30), last = String(x.last || '').replace(/[<>]/g, '').trim().slice(0, 30);
        const nick = cleanName(x.nick) || cleanName(first) || cleanName(last);
        if (!nick) return;
        if (/^gast \d+$/i.test(nick)) return; // Gäste sind fest eingebaut
        if (seen[nick.toLowerCase()]) { dup.push(nick); return; }
        seen[nick.toLowerCase()] = 1;
        list.push({ id: String(x.id || '').slice(0, 20) || ('p' + Date.now().toString(36) + i), nick: nick, first: first, last: last });
      });
      if (dup.length) return bad('Spitzname doppelt: ' + dup.join(', ') + ' – jeder Spitzname darf nur einmal vorkommen');
      // Spitzname geändert? Dann alte Spiele und Trainings mit umbenennen, damit die Statistik zusammenbleibt
      const old = {}; (state.people || []).forEach(function (o) { old[o.id] = o.nick; });
      let renamed = 0;
      list.forEach(function (x) { if (old[x.id] && old[x.id].toLowerCase() !== x.nick.toLowerCase()) { const r = renameAll(old[x.id], x.nick); renamed += r.matches + r.results; } });
      state.people = list;
      state.roster = list.map(function (x) { return x.nick; });
      // Fotos gelöschter Spieler entfernen; neue Spitznamen brauchen eine neue Zuordnung am Monitor
      const ids = {}; list.forEach(function (x) { ids[x.id] = 1; });
      Object.keys(photos).forEach(function (k) { if (!ids[k]) delete photos[k]; });
      savePhotos();
      mergeNames(); if (renamed) { saveArchive(); saveResults(); }
      changed(); save();
      return ok({ ok: true, count: state.roster.length, renamed: renamed });
    }

    return { code: 404, json: { error: 'Nicht gefunden' } };
  }

  // Alte Schreibweise eines Namens in allen Spielen, Trainings und Vorschlägen ersetzen
  function renameAll(from, to) {
    {
      const lf = from.toLowerCase(); let nm = 0, nr = 0;
      archive.forEach(function (mm) {
        (mm.players || []).forEach(function (pl) {
          if (String(pl.name).toLowerCase() === lf) { pl.name = to; nm++; }
          else if (mm.doubles && String(pl.name).indexOf('/') >= 0) {
            const parts = String(pl.name).split(/\s*\/\s*/), np = parts.map(function (x) { return x.toLowerCase() === lf ? to : x; });
            if (np.join() !== parts.join()) { pl.name = np.join(' / '); nm++; }
          }
        });
      });
      results.forEach(function (r) { if (String(r.name).toLowerCase() === lf) { r.name = to; nr++; } });
      state.recent = state.recent.map(function (n) { return n.toLowerCase() === lf ? to : n; });
      return { matches: nm, results: nr };
    }
  }

  decorate();
  return {
    handle: handle,
    state: function () { state.now = Date.now(); return state; },
    version: function () { return state.v; },
    onChange: function (fn) { listeners.push(fn); return function () { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    reload: function () {
      // Im Handy: Daten neu einlesen, wenn eine andere Ansicht (z. B. der Monitor) etwas geändert hat
      const s2 = storage.load('live'); if (s2 && s2.boards) state = s2;
      const a2 = storage.load('matches'); if (Array.isArray(a2)) archive = a2;
      const r2 = storage.load('results'); if (Array.isArray(r2)) results = r2;
      const e2 = storage.load('extra'); if (e2 && typeof e2 === 'object') extra = e2;
      const f2 = storage.load('photos'); if (f2 && typeof f2 === 'object') photos = f2;
      decorate();
    }
  };
}

module.exports = { createCore: createCore, EXT: EXT };
