// Baut die Trainings-App als Web-App für iPhone/iPad (und jedes Handy): läuft offline, Daten bleiben auf dem Gerät.
// Aufruf:  node build-pwa.js <Zielordner>    (Standard: ./pwa)
'use strict';
const fs = require('fs'), path = require('path');
const out = path.resolve(process.argv[2] || path.join(__dirname, 'pwa'));
const pub = path.join(__dirname, 'public');
fs.mkdirSync(out, { recursive: true });
const ver = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);

function page(file, title) {
let html = fs.readFileSync(path.join(pub, file), 'utf8');
const head = [
  '<script>window.DART_PWA = true;</script>',
  '<script src="local-core.js"></script>',
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="icon-180.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '<meta name="apple-mobile-web-app-title" content="' + title + '">'
].join('\n');
if (html.indexOf('<script src="/local.js"></script>') < 0) throw new Error('local.js-Einbindung nicht gefunden');
html = html.replace('<script src="/local.js"></script>', head).replace(/href="\/icon\.svg"/g, 'href="icon.svg"').replace(/src="\/logo\.png"/g, 'src="logo.png"').replace(/src="\/dartmeta\.js"/g, 'src="dartmeta.js"').replace(/src="\/foto\.js"/g, 'src="foto.js"');
html = html.replace('</body>', '<script>if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});</script>\n</body>');
return html;
}
// Training = Startseite der Web-App, dazu das X01-Spiel (Tablet-Eingabe) als spiel.html
fs.writeFileSync(path.join(out, 'index.html'), page('training.html', 'Dart Training'));
fs.writeFileSync(path.join(out, 'spiel.html'), page('tablet.html', 'Dart Training'));
fs.writeFileSync(path.join(out, 'mauer.html'), page('mauer.html', 'Dart Training'));
fs.writeFileSync(path.join(out, 'profil.html'), page('profil.html', 'Dart Training'));
for (const f of ['local-core.js', 'icon.svg', 'logo.png', 'dartmeta.js', 'foto.js']) fs.copyFileSync(path.join(pub, f), path.join(out, f));
for (const f of ['icon-180.png', 'icon-512.png']) if (fs.existsSync(path.join(__dirname, 'pwa-icons', f))) fs.copyFileSync(path.join(__dirname, 'pwa-icons', f), path.join(out, f));

fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'Dart Training – TV Riedenburg', short_name: 'Dart Training', start_url: './', scope: './',
  display: 'standalone', orientation: 'any', background_color: '#071d47', theme_color: '#071d47', lang: 'de',
  icons: [{ src: 'icon-180.png', sizes: '180x180', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }]
}, null, 2));

// Service Worker: alles zwischenspeichern, damit die App ohne Internet startet. Neue Version = neuer Cache-Name.
fs.writeFileSync(path.join(out, 'sw.js'), `var C = 'dart-training-${ver}';
var FILES = ['./', 'index.html', 'spiel.html', 'mauer.html', 'profil.html', 'foto.js', 'local-core.js', 'icon.svg', 'logo.png', 'dartmeta.js', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', function (e) { self.skipWaiting(); e.waitUntil(caches.open(C).then(function (c) { return c.addAll(FILES); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n !== C; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  // Netz zuerst (damit Updates ankommen), sonst Zwischenspeicher
  e.respondWith(fetch(e.request).then(function (r) { var cp = r.clone(); caches.open(C).then(function (c) { c.put(e.request, cp); }); return r; })
    .catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); }));
});
`);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
// Liveticker (eigene Seite, eigener Link): ../ticker → <out>/ticker
{ const td = path.join(__dirname, '..', 'ticker'); if (fs.existsSync(td)) { fs.mkdirSync(path.join(out, 'ticker'), { recursive: true }); fs.readdirSync(td).forEach(function (f) { fs.copyFileSync(path.join(td, f), path.join(out, 'ticker', f)); }); } }
console.log('Web-App gebaut in ' + out + ' (Version ' + ver + ')');

// ---------- Inhalte für die Android-Apps (Offline-/Demo-Modus) ----------
// Die APKs laden beim Start apk/manifest.json und holen sich geänderte Dateien – ohne Neuinstallation.
// minApp: kleinste App-Version (versionCode), die diese Inhalte verträgt.
{
  const crypto = require('crypto');
  const apkDir = path.join(out, 'apk');
  fs.mkdirSync(apkDir, { recursive: true });
  const files = {};
  fs.readdirSync(pub).sort().forEach(function (f) {
    const p = path.join(pub, f);
    if (!fs.statSync(p).isFile() || !/^[a-z0-9._-]+$/i.test(f)) return;
    const buf = fs.readFileSync(p);
    files[f] = crypto.createHash('sha1').update(buf).digest('hex');
    fs.writeFileSync(path.join(apkDir, f), buf);
  });
  const all = crypto.createHash('sha1').update(JSON.stringify(files)).digest('hex').slice(0, 12);
  let date = ''; try { date = fs.readFileSync(path.join(__dirname, 'version.txt'), 'utf8').trim(); } catch (e) { }
  fs.writeFileSync(path.join(apkDir, 'manifest.json'), JSON.stringify({ v: all, date: date, minApp: 1, files: files }, null, 1));
}
