package app.taskbridge.android;

import java.util.ArrayList;
import java.util.Locale;

import org.json.JSONArray;
import org.json.JSONObject;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** The app: a full-screen WebView showing the same Task String app as the PC, from the app's own files. */
public final class MainActivity extends Activity {
    private static final int REQ_VOICE = 1;
    private static final int REQ_NOTIFY = 2;
    private static final int REQ_MIC = 3;
    static final String ACTION_SAY = "app.taskbridge.android.SAY";
    static final String ACTION_TASK = "app.taskbridge.android.TASK";
    static final String ACTION_UPDATE = "app.taskbridge.android.UPDATE";
    private static volatile MainActivity live;
    private static final String MIC = "android.permission.RECORD_AUDIO";
    private static final String NOTIFY = "android.permission.POST_NOTIFICATIONS";

    Nearby nearby;
    private boolean nearbyWanted;
    private volatile boolean visible;
    private WebView web;
    private boolean pageReady;
    private JSONObject pendingPair;
    private boolean pendingAdd;
    private boolean pendingSay;
    private JSONObject pendingShare;
    private String pendingTask;
    private boolean pendingUpdate;
    private String voiceId;
    private String micId;
    private TextToSpeech tts;
    private boolean ttsReady;
    private String[] ttsQueued;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        nearby = new Nearby(this, new Nearby.Listener() {
            @Override
            public void nearby(JSONArray pcs) {
                JSONObject o = new JSONObject();
                try {
                    o.put("pcs", pcs);
                } catch (Exception ignored) {
                }
                deliver("nearby", o);
            }

            @Override
            public void paired(JSONObject result) {
                deliver("paired", result);
            }
        });
        web = new WebView(this);
        setContentView(web);
        if (Look.known(this)) Look.saved(this).wear(this, web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);           // tasks live in localStorage, like in a browser
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setSupportZoom(false);
        web.addJavascriptInterface(new Bridge(this), "TaskBridgeAndroid");
        s.setMediaPlaybackRequiresUserGesture(false); // a voice note can start from the home screen
        web.setWebChromeClient(new Chrome());
        web.setWebViewClient(new Client());
        live = this;
        if (saved == null) handleIntent(getIntent()); // drawn anew: it was handled the first time
        web.loadUrl(Assets.START_URL);
        askNotificationPermission(false);
        Alarms.schedule(this);
        SyncJob.schedule(this);
        TodayWidget.updateAll(this);
    }

    /** The page may use the microphone (once Android allows the app to), and nothing else. */
    private final class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            boolean ours = Assets.HOST.equals(request.getOrigin().getHost());
            boolean onlySound = request.getResources().length == 1
                    && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(request.getResources()[0]);
            if (ours && onlySound && checkSelfPermission(MIC) == PackageManager.PERMISSION_GRANTED) request.grant(request.getResources());
            else request.deny();
        }
    }

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (Assets.HOST.equals(u.getHost()) && "https".equals(u.getScheme())) return Assets.serve(MainActivity.this, u.getPath());
            // Nothing else may load inside the app.
            return Assets.error(403, "Blocked", new java.util.HashMap<String, String>());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            Uri u = Uri.parse(url);
            if (Assets.HOST.equals(u.getHost())) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u)); // other links open in the browser
            } catch (ActivityNotFoundException ignored) {
            }
            return true;
        }
    }

    /** Something changed outside the page, while it may be open. */
    static void tellPage(String event) {
        MainActivity a = live;
        if (a != null) a.deliver(event, new JSONObject());
    }

    static void tellPage(String event, JSONObject data) {
        MainActivity a = live;
        if (a != null) a.deliver(event, data);
    }

    /** Is somebody looking at the app? */
    static boolean onScreen() {
        MainActivity a = live;
        return a != null && a.visible;
    }

    // ------------------------------------------------------------------ intents (pairing link, widget +, share, reminder)

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        final Uri data = intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && data != null && "taskbridge".equals(data.getScheme())) {
            Toast.makeText(this, "Connecting to your PC…", Toast.LENGTH_SHORT).show();
            new Thread(new Runnable() {
                @Override
                public void run() {
                    deliver("paired", Net.pairFromLink(MainActivity.this, data));
                }
            }, "pair").start();
        } else if (TodayWidget.ACTION_ADD.equals(intent.getAction())) {
            deliver("add", new JSONObject());
        } else if (ACTION_SAY.equals(intent.getAction())) {
            deliver("voice", new JSONObject());
        } else if (ACTION_UPDATE.equals(intent.getAction())) {
            deliver("showUpdates", new JSONObject());
        } else if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            return; // opened from the recent apps: Android hands over the old text or task once more
        } else if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String text = text(intent, Intent.EXTRA_TEXT);
            String subject = text(intent, Intent.EXTRA_SUBJECT);
            if (text.isEmpty() && subject.isEmpty()) return;
            JSONObject o = new JSONObject();
            try {
                o.put("text", text).put("subject", subject);
            } catch (Exception ignored) {
            }
            deliver("share", o);
        } else if (ACTION_TASK.equals(intent.getAction())) {
            JSONObject o = new JSONObject();
            try {
                o.put("id", intent.getStringExtra("id"));
            } catch (Exception ignored) {
            }
            deliver("task", o);
        }
    }

    /** Text from another app: may be missing, styled or endless. */
    private static String text(Intent intent, String key) {
        CharSequence s = intent.getCharSequenceExtra(key);
        if (s == null) return "";
        return s.length() > 5000 ? s.subSequence(0, 5000).toString() : s.toString();
    }

    /** Send an event to the page, or keep it until the page has started. */
    private void deliver(String name, JSONObject data) {
        synchronized (this) {
            if (!pageReady) {
                if ("paired".equals(name)) pendingPair = data;
                if ("add".equals(name)) pendingAdd = true;
                if ("voice".equals(name)) pendingSay = true;
                if ("share".equals(name)) pendingShare = data;
                if ("showUpdates".equals(name)) pendingUpdate = true;
                if ("task".equals(name)) pendingTask = data.optString("id");
                return;
            }
        }
        js("window.__tbNative&&window.__tbNative.event(" + JSONObject.quote(name) + "," + data + ")");
    }

    synchronized String hello() {
        pageReady = true;
        JSONObject o = new JSONObject();
        try {
            o.put("app", "android");
            o.put("version", versionName());
            o.put("deviceName", Nearby.deviceName(this));
            o.put("localBrief", Store.prefs(this).getBoolean(Store.BRIEF_LOCAL, true));
            // What the app itself has saved. Android writes the page's own storage a little late, so after a
            // quick close the page may have forgotten that it is connected, or the latest tasks.
            JSONObject saved = new JSONObject();
            saved.put("server", Store.prefs(this).getString(Store.SERVER, ""));
            saved.put("key", Store.prefs(this).getString(Store.KEY, ""));
            saved.put("tasks", Store.loadTasks(this));
            o.put("saved", saved);
            if (pendingPair != null) o.put("pending", pendingPair);
            if (pendingAdd) o.put("add", true);
            if (pendingSay) o.put("say", true);
            if (pendingShare != null) o.put("share", pendingShare);
            if (pendingTask != null) o.put("task", pendingTask);
            if (pendingUpdate) o.put("updates", true);
            o.put("remind", Store.prefs(this).getBoolean(Store.REMIND, true));
            o.put("voice", Assets.has(this, "voice/model.bin"));
        } catch (Exception ignored) {
        }
        pendingPair = null;
        pendingAdd = false;
        pendingSay = false;
        pendingUpdate = false;
        pendingShare = null;
        pendingTask = null;
        return o.toString();
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    void reply(String id, JSONObject result) {
        js("window.__tbNative&&window.__tbNative.done(" + JSONObject.quote(id) + "," + result + ")");
    }

    private void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) web.evaluateJavascript(code, null);
            }
        });
    }

    // ------------------------------------------------------------------ lifecycle

    void wearLook() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) Look.saved(MainActivity.this).wear(MainActivity.this, web);
            }
        });
    }

    void wantNearby(final boolean on) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                setNearby(visible, on);
            }
        });
    }

    /** Looks for PCs only while the app is on screen and the page asked for it. */
    private void setNearby(boolean isVisible, boolean wanted) {
        visible = isVisible;
        nearbyWanted = wanted;
        if (visible && nearbyWanted) nearby.start();
        else nearby.stop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        Nearby.useWifi(this); // the phone may have changed networks meanwhile
        setNearby(true, nearbyWanted);
        boolean ready;
        synchronized (this) {
            ready = pageReady;
        }
        if (ready) js("window.__tbNative&&window.__tbNative.event('resume',{})");
    }

    @Override
    protected void onPause() {
        web.onPause();
        setNearby(false, nearbyWanted);
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Close an open dialog in the page first; otherwise leave the app.
        web.evaluateJavascript("window.__tbNative?window.__tbNative.back():false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (live == this) live = null;
        if (tts != null) tts.shutdown();
        tts = null;
        if (web != null) {
            web.removeJavascriptInterface("TaskBridgeAndroid");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // ------------------------------------------------------------------ notifications permission (Android 13+)

    void askNotificationPermission(boolean force) {
        if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(NOTIFY) == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences p = Store.prefs(this);
        if (!force && p.getBoolean(Store.ASKED_NOTIF, false)) return;
        p.edit().putBoolean(Store.ASKED_NOTIF, true).apply();
        requestPermissions(new String[] {NOTIFY}, REQ_NOTIFY);
    }

    // ------------------------------------------------------------------ voice input

    void askMic(String id) {
        if (checkSelfPermission(MIC) == PackageManager.PERMISSION_GRANTED) {
            micAnswer(id, true);
            return;
        }
        if (micId != null) micAnswer(micId, false);
        micId = id;
        requestPermissions(new String[] {MIC}, REQ_MIC);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] what, int[] given) {
        super.onRequestPermissionsResult(code, what, given);
        if (code != REQ_MIC || micId == null) return;
        String id = micId;
        micId = null;
        micAnswer(id, checkSelfPermission(MIC) == PackageManager.PERMISSION_GRANTED);
    }

    private void micAnswer(String id, boolean allowed) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", allowed);
        } catch (Exception ignored) {
        }
        reply(id, allowed ? o : Net.fail("not-allowed", "Task String may not use the microphone. Allow it in the phone's Settings, under Apps, Task String, Permissions."));
    }

    @SuppressWarnings("deprecation")
    void startVoice(String id, String lang) {
        if (voiceId != null) reply(voiceId, new JSONObject());
        voiceId = id;
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, getString(R.string.voice_prompt));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        try {
            startActivityForResult(i, REQ_VOICE);
        } catch (ActivityNotFoundException e) {
            voiceId = null;
            reply(id, Net.fail("unsupported", "This phone has no voice input app. Use the microphone key on your keyboard instead."));
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_VOICE || voiceId == null) return;
        String id = voiceId;
        voiceId = null;
        JSONObject out = new JSONObject();
        if (resultCode == RESULT_OK && data != null) {
            ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null && !r.isEmpty()) {
                try {
                    out.put("text", r.get(0));
                } catch (Exception ignored) {
                }
            }
        }
        reply(id, out);
    }

    // ------------------------------------------------------------------ read aloud

    void speak(String text, String lang) {
        if (text == null || text.isEmpty()) return;
        if (tts != null && ttsReady) {
            speakNow(text, lang);
            return;
        }
        ttsQueued = new String[] {text, lang};
        if (tts != null) return; // still starting; the queued text is spoken when it's ready
        final Handler ui = new Handler(Looper.getMainLooper());
        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(final int status) {
                // Android calls this from inside the constructor when the phone has no speech
                // engine at all, i.e. before `tts` is assigned. Handle it afterwards.
                ui.post(new Runnable() {
                    @Override
                    public void run() {
                        ttsInit(status);
                    }
                });
            }
        });
    }

    private void ttsInit(int status) {
        if (tts == null) return; // activity closed meanwhile
        if (status != TextToSpeech.SUCCESS) {
            tts.shutdown();
            tts = null; // try again next time: the user may install a voice meanwhile
            ttsQueued = null;
            noVoice();
            return;
        }
        ttsReady = true;
        if (ttsQueued != null) {
            speakNow(ttsQueued[0], ttsQueued[1]);
            ttsQueued = null;
        }
    }

    private void noVoice() {
        Toast.makeText(this, "This phone has no text-to-speech voice. Install \"Speech Services by Google\" from the Play Store, then try again.", Toast.LENGTH_LONG).show();
    }

    private void speakNow(String text, String lang) {
        int r = TextToSpeech.LANG_NOT_SUPPORTED;
        if (lang != null && !lang.isEmpty()) r = tts.setLanguage(Locale.forLanguageTag(lang));
        if (r < 0) r = tts.setLanguage(Locale.getDefault()); // chosen language has no voice: use the phone's
        if (r < 0) tts.setLanguage(Locale.US);
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "taskbridge-day") != TextToSpeech.SUCCESS) noVoice();
    }

    // ------------------------------------------------------------------ export

    void share(String name, String text) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_SUBJECT, name);
        send.putExtra(Intent.EXTRA_TEXT, text);
        try {
            startActivity(Intent.createChooser(send, "Export tasks"));
        } catch (ActivityNotFoundException ignored) {
        }
    }
}
