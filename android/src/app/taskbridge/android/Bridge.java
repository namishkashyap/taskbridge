package app.taskbridge.android;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONObject;

import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

/**
 * window.TaskBridgeAndroid inside the page (see web/app.js, "Android app bridge").
 * Calls with an id answer later through window.__tbNative.done(id, result).
 * Only the app's own bundled page is ever loaded, so only it can call these.
 */
final class Bridge {
    private final MainActivity activity;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    Bridge(MainActivity activity) {
        this.activity = activity;
    }

    /** Called once when the page starts: app version, settings, and a pairing that arrived before the page was ready. */
    @JavascriptInterface
    public String hello() {
        return activity.hello();
    }

    @JavascriptInterface
    public void http(final String id, final String method, final String url, final String headers, final String body,
                     final int timeoutMs) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                JSONObject h;
                try {
                    h = new JSONObject(headers == null || headers.isEmpty() ? "{}" : headers);
                } catch (Exception e) {
                    h = new JSONObject();
                }
                activity.reply(id, Net.request(activity, method, url, h, body, timeoutMs, null));
            }
        });
    }

    /** Pair with a typed address and code. */
    @JavascriptInterface
    public void pair(final String id, final String host, final String key) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                activity.reply(id, Net.pairTyped(activity, host == null ? "" : host, key == null ? "" : key));
            }
        });
    }

    /** Look for PCs while the page needs one. The page hears back through the "nearby" and "paired" events. */
    @JavascriptInterface
    public void nearby(boolean on) {
        activity.wantNearby(on);
    }

    @JavascriptInterface
    public void nearbyConnect(String hubId) {
        activity.nearby.connect(hubId);
    }

    /** The paired PC doesn't answer: maybe it has a new address. */
    @JavascriptInterface
    public void refind(final String id) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                activity.reply(id, Nearby.refind(activity, true));
            }
        });
    }

    @JavascriptInterface
    public void setDevice(String id, String name, boolean aloneByChoice) {
        SharedPreferences.Editor ed = Store.prefs(activity).edit();
        if (id != null && id.matches("[A-Za-z0-9-]{8,64}")) ed.putString(Store.DEVICE_ID, id);
        ed.putString(Store.DEVICE_NAME, name == null ? "" : name).putBoolean(Store.ALONE, aloneByChoice).apply();
    }

    /** May the page listen? Asks for the microphone the first time. */
    @JavascriptInterface
    public void mic(final String id) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.askMic(id);
            }
        });
    }

    @JavascriptInterface
    public void voice(final String id, final String lang) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.startVoice(id, lang);
            }
        });
    }

    @JavascriptInterface
    public void speak(final String text, final String lang) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.speak(text, lang);
            }
        });
    }

    /** The page's tasks, for the widget and the morning brief. Server and code are kept for the brief's refresh. */
    @JavascriptInterface
    public void saveSnapshot(final String tasksJson, final String server, final String key) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                Store.saveFromPage(activity, tasksJson == null ? "[]" : tasksJson);
                SharedPreferences.Editor ed = Store.prefs(activity).edit();
                if (server != null && !server.isEmpty()) ed.putString(Store.SERVER, server);
                if (key != null && !key.isEmpty()) ed.putString(Store.KEY, key);
                ed.apply();
                TodayWidget.updateAll(activity);
                Alarms.remind(activity);
            }
        });
    }

    /** The colours of the page, for the system bars and the widget. */
    @JavascriptInterface
    public void setLook(final String json) {
        if (json == null || json.length() > 1000 || json.equals(Store.prefs(activity).getString(Store.LOOK, ""))) return;
        Store.prefs(activity).edit().putString(Store.LOOK, json).commit();
        activity.wearLook();
        TodayWidget.updateAll(activity);
    }

    /** The page shows the texts from other devices: no notification needed for these. */
    @JavascriptInterface
    public void sentSeen(String ids) {
        if (ids == null || ids.length() > 4000) return;
        Store.prefs(activity).edit().putString(Store.SENT_SEEN, ids).commit();
        Alarms.clearSent(activity);
    }

    /** The user removed the pairing code in the settings. */
    @JavascriptInterface
    public void forget() {
        Store.prefs(activity).edit().remove(Store.KEY).remove(Store.SERVER).apply();
    }

    /** Brief settings from the PC (digestEnabled, digestTime). */
    @JavascriptInterface
    public void setBrief(boolean enabled, String time) {
        SharedPreferences.Editor ed = Store.prefs(activity).edit().putBoolean(Store.BRIEF_HUB, enabled);
        if (time != null && time.matches("([01]\\d|2[0-3]):[0-5]\\d")) ed.putString(Store.BRIEF_TIME, time);
        ed.apply();
        Alarms.schedule(activity);
    }

    /** "Morning brief as a notification on this phone" in Settings. */
    @JavascriptInterface
    public void setLocalBrief(boolean on) {
        Store.prefs(activity).edit().putBoolean(Store.BRIEF_LOCAL, on).apply();
        Alarms.schedule(activity);
        if (on) activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.askNotificationPermission(true);
            }
        });
    }

    /** "Remind me on this phone when a task's time comes" in Settings. */
    @JavascriptInterface
    public void setRemind(boolean on) {
        Store.prefs(activity).edit().putBoolean(Store.REMIND, on).commit();
        Alarms.remind(activity);
        if (on) activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.askNotificationPermission(true);
            }
        });
    }

    /** Tasks changed from a notification that the page does not have yet. */
    @JavascriptInterface
    public String changes() {
        return Store.changes(activity).toString();
    }

    /** Updates in Settings: {channel?, auto?, do?: check|install|allow}; answers how things are. */
    @JavascriptInterface
    public void updates(final String id, final String ask) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                JSONObject q;
                try {
                    q = new JSONObject(ask);
                } catch (Exception e) {
                    q = new JSONObject();
                }
                activity.reply(id, Updates.ask(activity, q));
            }
        });
    }

    @JavascriptInterface
    public void share(final String name, final String text) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.share(name, text);
            }
        });
    }
}
