package app.taskbridge.android;

import java.io.IOException;
import java.net.DatagramSocket;
import java.net.Socket;
import java.util.LinkedHashMap;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONObject;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.provider.Settings;

/**
 * While the app is open and has no PC (or can't reach it): keeps looking for PCs on the Wi-Fi, talks to them
 * about pairing, and tells the page what it sees. Also finds a paired PC again when its address changed.
 */
final class Nearby implements Runnable {
    interface Listener {
        void nearby(JSONArray pcs);

        void paired(JSONObject result);
    }

    private final Context c;
    private final Listener listener;
    private final Map<String, PairSession> sessions = new LinkedHashMap<String, PairSession>();
    private volatile Thread thread;

    Nearby(Context c, Listener listener) {
        this.c = c.getApplicationContext();
        this.listener = listener;
    }

    synchronized void start() {
        if (thread != null) return;
        thread = new Thread(this, "nearby");
        thread.start();
    }

    synchronized void stop() {
        Thread t = thread;
        thread = null;
        if (t != null) t.interrupt();
    }

    /** The user tapped Connect. */
    void connect(String hubId) {
        PairSession s;
        synchronized (sessions) {
            s = sessions.get(hubId);
        }
        if (s != null) s.want = true;
    }

    @Override
    public void run() {
        WifiManager.MulticastLock lock = lock(c); // without it, Wi-Fi drops broadcasts to save power
        Map<String, Long> heard = new LinkedHashMap<String, Long>();
        String shown = null;
        int empty = 0;
        long nextLook = 0;
        try {
            while (thread == Thread.currentThread()) {
                long now = System.currentTimeMillis();
                if (now >= nextLook) {
                    boolean none = heard.isEmpty();
                    Map<String, Finder.Hub> hubs = Finder.ask(deviceId(c), deviceName(c), Finder.PORT, none ? 1500 : 700, null, useWifi(c), null);
                    if (hubs.isEmpty() && none && empty++ % 5 == 1) hubs = Finder.scan(Net.DEFAULT_HTTP, Net.via);
                    now = System.currentTimeMillis();
                    for (Finder.Hub h : hubs.values()) {
                        heard.put(h.id, now);
                        synchronized (sessions) {
                            PairSession s = sessions.get(h.id);
                            if ((s == null && sessions.size() < 4) || (s != null && !s.hub.host.equals(h.host) && "blocked".equals(s.state))) {
                                sessions.put(h.id, new PairSession(h, deviceId(c), deviceName(c)));
                            }
                        }
                    }
                    nextLook = now + (heard.isEmpty() ? 1500 : 5000);
                }
                PairSession[] all;
                synchronized (sessions) {
                    all = sessions.values().toArray(new PairSession[0]);
                }
                JSONArray view = new JSONArray();
                for (PairSession s : all) {
                    s.step();
                    if (thread != Thread.currentThread()) return;
                    if ("connected".equals(s.state)) {
                        thread = null;
                        synchronized (sessions) {
                            sessions.clear();
                        }
                        JSONObject r = Net.save(c, s.pem, s.hub.fp, "https://" + s.hub.host + ":" + s.hub.https, s.key, s.hub.name);
                        listener.paired(r);
                        return;
                    }
                    // Scanned PCs may not answer broadcasts; a working conversation also counts as "still there".
                    if (!"blocked".equals(s.state) && !"found".equals(s.state)) heard.put(s.hub.id, System.currentTimeMillis());
                    Long at = heard.get(s.hub.id);
                    if (at == null || System.currentTimeMillis() - at > 20000) {
                        heard.remove(s.hub.id);
                        synchronized (sessions) {
                            sessions.remove(s.hub.id);
                        }
                        continue;
                    }
                    JSONObject o = new JSONObject();
                    o.put("id", s.hub.id);
                    o.put("name", s.hub.name);
                    o.put("state", s.state);
                    o.put("number", s.number);
                    o.put("want", s.want);
                    view.put(o);
                }
                if (!view.toString().equals(shown)) {
                    shown = view.toString();
                    listener.nearby(view);
                }
                Thread.sleep(1000);
            }
        } catch (InterruptedException e) {
            // stopped
        } catch (Exception e) {
            android.util.Log.w("TaskBridge", "nearby stopped", e);
        } finally {
            if (lock != null) lock.release();
            synchronized (this) {
                if (thread == Thread.currentThread()) thread = null;
            }
        }
    }

    // ------------------------------------------------------------------ used by the background job too

    static WifiManager.MulticastLock lock(Context c) {
        try {
            WifiManager w = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            WifiManager.MulticastLock l = w.createMulticastLock("taskbridge");
            l.setReferenceCounted(false);
            l.acquire();
            return l;
        } catch (Exception e) {
            return null;
        }
    }

    /** Send through Wi-Fi (or a cable) even if the phone prefers mobile data; null = let Android choose. */
    static Finder.Via useWifi(Context c) {
        Finder.Via via = null;
        final Network n = wifi(c);
        if (n != null) {
            via = new Finder.Via() {
                @Override
                public void bind(DatagramSocket s) throws IOException {
                    n.bindSocket(s);
                }

                @Override
                public void bind(Socket s) throws IOException {
                    n.bindSocket(s);
                }
            };
        }
        Net.network = n;
        Net.via = via;
        return via;
    }

    static Network wifi(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities cap = cm.getNetworkCapabilities(n);
                if (cap != null && !cap.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                        && (cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || cap.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) return n;
            }
        } catch (Exception e) {
            // fall through
        }
        return null;
    }

    static String deviceId(Context c) {
        SharedPreferences p = Store.prefs(c);
        String id = p.getString(Store.DEVICE_ID, "");
        if (id.isEmpty()) {
            id = java.util.UUID.randomUUID().toString().replace("-", "");
            p.edit().putString(Store.DEVICE_ID, id).apply();
        }
        return id;
    }

    /** The name set on the phone ("Anna's Pixel"), or its model ("Pixel 8"). */
    static String deviceName(Context c) {
        String n = Store.prefs(c).getString(Store.DEVICE_NAME, "");
        if (n.isEmpty()) {
            try {
                n = Settings.Global.getString(c.getContentResolver(), "device_name");
            } catch (Exception e) {
                n = null;
            }
        }
        return n == null || n.trim().isEmpty() ? Build.MODEL : n.trim();
    }

    /**
     * The paired PC doesn't answer at its saved address: look for it. Its id comes from its certificate, and
     * the next request checks that certificate, so another PC can't take its place.
     * Returns {found, server, blocked, others}.
     */
    static JSONObject refind(Context c, boolean scan) {
        SharedPreferences p = Store.prefs(c);
        String fp = p.getString(Store.CA_FP, "");
        String mine = fp.length() == 64 ? fp.substring(0, 16) : "";
        JSONObject out = new JSONObject();
        WifiManager.MulticastLock lock = lock(c);
        try {
            Map<String, Finder.Hub> hubs = Finder.ask(deviceId(c), deviceName(c), Finder.PORT, 2000, mine, useWifi(c), null);
            if (hubs.isEmpty() && scan) hubs = Finder.scan(Net.DEFAULT_HTTP, Net.via);
            Finder.Hub h = hubs.get(mine);
            out.put("found", h != null);
            out.put("others", hubs.size() - (h != null ? 1 : 0));
            if (h != null) {
                String server = "https://" + h.host + ":" + h.https;
                boolean open = Finder.open(h.host, h.https, 2000, Net.via);
                out.put("blocked", !open);
                out.put("name", h.name);
                if (open) {
                    p.edit().putString(Store.SERVER, server).apply();
                    out.put("server", server);
                }
            }
        } catch (Exception e) {
            // nothing found
        } finally {
            if (lock != null) lock.release();
        }
        return out;
    }
}
