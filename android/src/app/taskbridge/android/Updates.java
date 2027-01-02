package app.taskbridge.android;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

import org.json.JSONException;
import org.json.JSONObject;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

/**
 * New versions of the app from its GitHub releases. The lists and their rules are those of hub/updates.py; release.json in the
 * app's files says where they are (without it the app never looks). Android itself takes only an app signed with the same key.
 */
public final class Updates extends BroadcastReceiver {
    static final String INSTALLED = "app.taskbridge.android.INSTALLED";
    private static final String CHANNEL = "updateChannel", AUTO = "updateAuto", CHECKED = "updateChecked", FOUND = "updateFound", TOLD = "updateTold";
    private static final long SOON = 10 * 60 * 1000L;       // opening the app looks for a new version, but not more often than this
    private static final int FLAG_MUTABLE = 0x02000000;

    private static volatile String busy = "";      // checking, downloading or installing
    private static volatile String problem = "";
    private static volatile int progress;

    // ------------------------------------------------------------------ how things are

    private static JSONObject release(Context c) {
        try {
            InputStream in = c.getAssets().open("release.json");
            try {
                return new JSONObject(new String(Store.readAll(in), Store.UTF8));
            } finally {
                in.close();
            }
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static String base(Context c) {
        String b = release(c).optString("base");
        return b.startsWith("https://") || b.startsWith("http://127.0.0.1:") ? b : "";
    }

    private static String channel(Context c) {
        String ch = Store.prefs(c).getString(CHANNEL, release(c).optString("channel", "stable"));
        return "beta".equals(ch) ? "beta" : "stable";
    }

    private static String current(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    /** What was found earlier, as long as it is still newer than this version. */
    private static JSONObject found(Context c) {
        try {
            JSONObject f = new JSONObject(Store.prefs(c).getString(FOUND, "{}"));
            return Versions.order(f.optString("version")) > Versions.order(current(c)) ? f : null;
        } catch (JSONException e) {
            return null;
        }
    }

    /** "Install unknown apps" for Task String. Before Android 8 it was one switch for the whole phone. */
    private static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT < 26) return true;
        try {
            return (Boolean) PackageManager.class.getMethod("canRequestPackageInstalls").invoke(c.getPackageManager());
        } catch (Exception e) {
            return false;
        }
    }

    static JSONObject view(Context c) {
        JSONObject o = new JSONObject();
        try {
            JSONObject f = found(c);
            String state = base(c).isEmpty() ? "off" : !busy.isEmpty() ? busy : !problem.isEmpty() ? "error"
                    : f == null ? "idle" : allowed(c) ? "available" : "permission";
            o.put("state", state).put("current", current(c)).put("message", problem).put("progress", progress).put("channel", channel(c))
                    .put("auto", Store.prefs(c).getBoolean(AUTO, true)).put("checkedAt", Store.prefs(c).getLong(CHECKED, 0));
            if (f != null) o.put("version", f.optString("version")).put("notes", f.optString("notes")).put("size", f.optLong("size"));
        } catch (JSONException ignored) {
            // names and values are always valid
        }
        return o;
    }

    /** From the page: {channel?, auto?, do?: check|install|allow|look}; it says look when the app is opened. */
    static JSONObject ask(final Context context, JSONObject q) {
        final Context c = context.getApplicationContext();
        SharedPreferences.Editor ed = Store.prefs(c).edit();
        String ch = q.optString("channel");
        if (busy.isEmpty() && (ch.equals("stable") || ch.equals("beta")) && !ch.equals(channel(c))) {
            ed.putString(CHANNEL, ch).remove(FOUND);
            problem = "";
        }
        if (q.has("auto")) ed.putBoolean(AUTO, q.optBoolean("auto"));
        ed.commit();
        long ago = System.currentTimeMillis() - Store.prefs(c).getLong(CHECKED, 0);
        boolean look = "look".equals(q.optString("do")) && Store.prefs(c).getBoolean(AUTO, true) && (ago < 0 || ago >= SOON);
        final String what = look ? "check" : q.optString("do");
        if (base(c).isEmpty() || !busy.isEmpty()) return view(c);
        if ("allow".equals(what)) {
            try {
                context.startActivity(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES", Uri.parse("package:" + c.getPackageName()))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (RuntimeException e) {
                problem = "Open the phone's Settings and allow Task String to install apps.";
            }
        } else if ("check".equals(what) || ("install".equals(what) && found(c) != null)) {
            busy = "check".equals(what) ? "checking" : "downloading";
            new Thread(new Runnable() {
                @Override
                public void run() {
                    if ("check".equals(what)) check(c);
                    else install(c);
                }
            }, "update").start();
        }
        return view(c);
    }

    /** From the background job, a few times a day on Wi-Fi: look, and update when nobody is using the app. */
    static void background(Context c) {
        if (base(c).isEmpty() || !Store.prefs(c).getBoolean(AUTO, true) || !busy.isEmpty()) return;
        check(c);
        JSONObject f = found(c);
        if (f == null) return;
        if (allowed(c) && !MainActivity.onScreen()) {
            install(c);
            return;
        }
        MainActivity.tellPage("update", view(c));
        if (!MainActivity.onScreen()) tell(c, f.optString("version"));
    }

    /** Once for each version. */
    private static void tell(Context c, String version) {
        if (version.equals(Store.prefs(c).getString(TOLD, ""))) return;
        Store.prefs(c).edit().putString(TOLD, version).apply();
        Alarms.showUpdate(c, version);
    }

    // ------------------------------------------------------------------ the work

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection(); // GitHub sends on to another address: followed
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setUseCaches(false);
        conn.setRequestProperty("User-Agent", "TaskString");
        return conn;
    }

    private static void check(Context c) {
        busy = "checking";
        problem = "";
        try {
            List<JSONObject> lists = new ArrayList<JSONObject>();
            for (String url : Versions.feeds(base(c), channel(c))) {
                HttpURLConnection conn = open(url);
                try {
                    int status = conn.getResponseCode();
                    if (status == 404) continue; // nothing was released there yet
                    if (status != 200) throw new IOException("HTTP " + status);
                    lists.add(new JSONObject(new String(Store.readAll(conn.getInputStream()), Store.UTF8)));
                } finally {
                    conn.disconnect();
                }
            }
            JSONObject f = Versions.pick(lists, current(c), base(c));
            Store.prefs(c).edit().putLong(CHECKED, System.currentTimeMillis()).putString(FOUND, f == null ? "{}" : f.toString()).commit();
        } catch (Exception e) {
            problem = "The list of versions could not be read. Is the phone online?";
        }
        busy = "";
    }

    private static void install(Context c) {
        busy = "downloading";
        problem = "";
        progress = 0;
        File file = new File(c.getCacheDir(), "update.apk");
        try {
            JSONObject f = found(c);
            if (f == null) throw new IOException("nothing to install");
            fetch(f, file);
            busy = "installing";
            hand(c, file);
            return; // onReceive hears how it went
        } catch (SecurityException e) {
            problem = "The download was damaged. Nothing was changed.";
        } catch (Exception e) {
            android.util.Log.w("TaskBridge", "update failed", e);
            problem = "downloading".equals(busy) ? "The download stopped. Nothing was changed." : "Android did not take the new version.";
        } finally {
            if (!file.delete()) file.deleteOnExit();
        }
        busy = "";
    }

    private static void fetch(JSONObject f, File to) throws Exception {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        long size = f.getLong("size"), got = 0;
        HttpURLConnection conn = open(f.getString("url"));
        try {
            if (conn.getResponseCode() != 200) throw new IOException("HTTP " + conn.getResponseCode());
            InputStream in = conn.getInputStream();
            OutputStream out = new FileOutputStream(to);
            try {
                byte[] b = new byte[65536];
                for (int n; got <= size && (n = in.read(b)) > 0; ) {
                    got += n;
                    sha.update(b, 0, n);
                    out.write(b, 0, n);
                    progress = (int) Math.min(100, got * 100 / size);
                }
            } finally {
                out.close();
            }
        } finally {
            conn.disconnect();
        }
        StringBuilder hex = new StringBuilder();
        for (byte x : sha.digest()) hex.append(String.format("%02x", x));
        if (got != size || !hex.toString().equals(f.getString("sha256"))) throw new SecurityException("not the file of the list");
    }

    /** Hands the file to Android. It asks the user, or not: an app may update itself quietly from Android 12 on. */
    private static void hand(Context c, File file) throws IOException {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                PackageInstaller.SessionParams.class.getMethod("setRequireUserAction", int.class).invoke(p, 2 /* USER_ACTION_NOT_REQUIRED */);
            } catch (Exception ignored) {
                // then it asks
            }
        }
        int id = pi.createSession(p);
        PackageInstaller.Session s = pi.openSession(id);
        try {
            OutputStream out = s.openWrite("app", 0, file.length());
            InputStream in = new FileInputStream(file);
            try {
                byte[] b = new byte[65536];
                for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                s.fsync(out);
            } finally {
                in.close();
                out.close();
            }
            Intent heard = new Intent(c, Updates.class).setAction(INSTALLED);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? FLAG_MUTABLE : 0); // Android adds the result
            s.commit(PendingIntent.getBroadcast(c, id, heard, flags).getIntentSender());
        } catch (IOException e) {
            s.abandon();
            throw e;
        } catch (RuntimeException e) {
            s.abandon();
            throw e;
        } finally {
            s.close();
        }
    }

    /** How the installation went. After a good one Android has closed the app already. */
    @Override
    public void onReceive(Context c, Intent i) {
        if (!INSTALLED.equals(i.getAction())) return;
        int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        busy = "";
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent question = i.getParcelableExtra(Intent.EXTRA_INTENT);
            JSONObject f = found(c);
            if (question != null && MainActivity.onScreen()) c.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            else if (f != null) tell(c, f.optString("version"));
        } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
            android.util.Log.w("TaskBridge", "update: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            problem = status == PackageInstaller.STATUS_FAILURE_STORAGE ? "There is not enough free space on the phone."
                    : status == PackageInstaller.STATUS_FAILURE_CONFLICT ? "This app was signed by someone else. Install the new one by hand." : "Android did not take the new version.";
        }
        MainActivity.tellPage("update", view(c));
    }
}
