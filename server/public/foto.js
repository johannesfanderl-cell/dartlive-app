/* Spielerfotos für Monitor, Profil und Turnier-Fernseher.
   DartFoto.sync(state, fertig) lädt die Fotos neu, sobald sich state.photoV ändert.
   DartFoto.img(name, klasse) liefert ein <img> (oder '' ohne Foto). */
(function () {
  var F = window.DartFoto = { byId: {}, map: {}, v: -1, busy: false, people: [] };
  function build() {
    var m = {}, P = F.people || [];
    for (var i = 0; i < P.length; i++) if (P[i] && F.byId[P[i].id]) m[String(P[i].nick).toLowerCase()] = F.byId[P[i].id];
    F.map = m;
  }
  F.sync = function (state, cb) {
    var v = (state && state.photoV) || 0;
    F.people = (state && state.people) || [];
    if (v === F.v) { build(); return; }
    if (F.busy) return;
    if (!v) { F.v = 0; F.byId = {}; build(); if (cb) cb(); return; }
    F.busy = true;
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      F.busy = false;
      if (x.status !== 200) return; // beim nächsten Stand erneut versuchen
      try { var d = JSON.parse(x.responseText); F.byId = d.byId || {}; F.v = v; } catch (e) { return; }
      build();
      if (cb) cb();
    };
    x.open('GET', '/api/photos?_=' + v, true);
    x.send();
  };
  F.byPid = function (id) { return F.byId[id] || ''; };
  F.src = function (name) { return F.map[String(name == null ? '' : name).toLowerCase()] || ''; };
  // Foto oder – ohne Foto – runder Platzhalter mit Anfangsbuchstaben (Gäste: „G“)
  F.av = function (name, cls) {
    var s = F.src(name);
    if (s) return '<img class="dfoto' + (cls ? ' ' + cls : '') + '" src="' + s + '" alt="">';
    var n = String(name == null ? '' : name).replace(/^\s+/, ''), c = /^gast \d+$/i.test(n) ? 'G' : n.charAt(0).toUpperCase();
    c = c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return '<span class="dini' + (cls ? ' ' + cls : '') + '"><span>' + (c || '?') + '</span></span>';
  };
  F.img = function (name, cls) {
    var s = F.src(name);
    return s ? '<img class="dfoto' + (cls ? ' ' + cls : '') + '" src="' + s + '" alt="">' : '';
  };
})();
