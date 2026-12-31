package de.tvriedenburg.dartlive;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Iterator;

/**
 * Automatische Aktualisierung der Inhalte (Seiten, Spiele, Statistik) im Offline-/Demo-Modus.
 * Beim Start wird apk/manifest.json von GitHub Pages geladen. Dateien, die sich von den in der APK
 * eingebauten unterscheiden, werden in einen eigenen Ordner geladen und dann statt der eingebauten
 * ausgeliefert. Ohne Internet läuft die zuletzt geladene Version weiter; Spielstände bleiben unberührt.
 */
public class WebUpdate {

    static final String BASE = "https://johannesfanderl-cell.github.io/dartlive-app/apk/";
    private static final String PREFS = "webupdate";

    public interface Done { void updated(String date); }

    /** Ordner mit den geladenen Inhalten (oder null, wenn es keine gibt). */
    public static File dir(Context ctx) {
        File d = new File(ctx.getFilesDir(), "web");
        return d.isDirectory() ? d : null;
    }

    /** Geladene Datei für den Namen (oder null → eingebaute Datei aus der APK verwenden). */
    public static File file(Context ctx, String name) {
        File d = dir(ctx);
        if (d == null || name.contains("/") || name.contains("..")) return null;
        File f = new File(d, name);
        return f.isFile() ? f : null;
    }

    /** Beim App-Start (vor dem ersten Laden): nach einer neuen APK-Installation gelten wieder die eingebauten Dateien. */
    @SuppressWarnings("deprecation")
    public static void prepare(Context ctx) {
        try {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            int appVersion = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionCode;
            if (sp.getInt("app", -1) != appVersion) {
                deleteDir(new File(ctx.getFilesDir(), "web"));
                sp.edit().putInt("app", appVersion).remove("v").remove("date").apply();
            }
        } catch (Exception ignored) { }
    }

    public static String date(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("date", "");
    }

    /** Prüft im Hintergrund auf neue Inhalte; ruft done auf dem Hintergrund-Thread auf, wenn etwas neu geladen wurde. */
    public static void check(final Context app, final Done done) {
        new Thread(new Runnable() {
            @Override public void run() {
                try { run1(app.getApplicationContext(), done); } catch (Throwable ignored) { /* kein Internet o. ä. – alte Version bleibt */ }
            }
        }, "WebUpdate").start();
    }

    @SuppressWarnings("deprecation")
    private static void run1(Context ctx, Done done) throws Exception {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        int appVersion = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionCode;
        JSONObject man = new JSONObject(new String(get(BASE + "manifest.json?t=" + System.currentTimeMillis()), "UTF-8"));
        String v = man.optString("v", "");
        if (v.isEmpty() || v.equals(sp.getString("v", ""))) return;
        if (man.optInt("minApp", 1) > appVersion) return;
        JSONObject files = man.getJSONObject("files");

        File tmp = new File(ctx.getFilesDir(), "web-neu");
        deleteDir(tmp);
        if (!tmp.mkdirs()) return;
        int loaded = 0;
        Iterator<String> it = files.keys();
        while (it.hasNext()) {
            String name = it.next(), sha = files.getString(name);
            if (!name.matches("[A-Za-z0-9._-]+")) continue;
            if (sha.equals(assetSha(ctx, name))) continue; // gleich wie in der APK eingebaut
            byte[] data = get(BASE + name + "?v=" + v);
            if (!sha.equals(sha1(data))) throw new Exception("Prüfsumme falsch: " + name);
            FileOutputStream out = new FileOutputStream(new File(tmp, name));
            try { out.write(data); } finally { out.close(); }
            loaded++;
        }
        File web = new File(ctx.getFilesDir(), "web");
        boolean hadOld = web.isDirectory();
        deleteDir(web);
        if (loaded > 0 && !tmp.renameTo(web)) throw new Exception("Umbenennen fehlgeschlagen");
        deleteDir(tmp);
        String date = man.optString("date", "");
        sp.edit().putString("v", v).putString("date", date).apply();
        // Nur melden, wenn sich wirklich etwas an den angezeigten Inhalten geändert hat
        if (done != null && (loaded > 0 || hadOld)) done.updated(date);
    }

    private static String assetSha(Context ctx, String name) {
        try {
            InputStream in = ctx.getAssets().open(name);
            try { return sha1(readAll(in)); } finally { in.close(); }
        } catch (Exception e) { return ""; }
    }

    private static byte[] get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(6000);
        c.setReadTimeout(15000);
        c.setUseCaches(false);
        try {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream();
            try { return readAll(in); } finally { in.close(); }
        } finally { c.disconnect(); }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        return bo.toByteArray();
    }

    private static String sha1(byte[] data) throws Exception {
        byte[] h = MessageDigest.getInstance("SHA-1").digest(data);
        StringBuilder sb = new StringBuilder();
        for (byte b : h) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static void deleteDir(File d) {
        if (d == null || !d.exists()) return;
        File[] l = d.listFiles();
        if (l != null) for (File f : l) { if (f.isDirectory()) deleteDir(f); else f.delete(); }
        d.delete();
    }
}
