package app.taskbridge.android;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Locale;

import org.json.JSONObject;

/**
 * Pairing with a PC that was found on the network, without typing a code (hub/nearby.py has the protocol).
 * Everything goes over HTTPS with the PC's own certificate; the number on both screens proves that it is
 * really that PC's certificate and not somebody in between. Plain Java, tested against a real hub.
 */
final class PairSession {
    final Finder.Hub hub;
    /** found, blocked, available, waiting (tapped here), approved (pressed on the PC), declined, connected */
    volatile String state = "found";
    volatile String number = "";
    volatile boolean want;
    String key;
    String pem;

    private final String device;
    private final String name;
    private String id;
    private String secret;

    PairSession(Finder.Hub hub, String device, String name) {
        this.hub = hub;
        this.device = device;
        this.name = name;
    }

    static String commitment(String nonce, String fp, String device) {
        return Net.sha256Hex(("tb-commit|" + nonce + "|" + fp + "|" + device).getBytes(Store.UTF8));
    }

    static String matchNumber(String fp, String phoneNonce, String hubNonce, String device) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256")
                .digest(("tb-number|" + fp + "|" + phoneNonce + "|" + hubNonce + "|" + device).getBytes(Store.UTF8));
        java.math.BigInteger n = new java.math.BigInteger(1, java.util.Arrays.copyOf(d, 8));
        return String.format(Locale.US, "%04d", n.mod(java.math.BigInteger.valueOf(10000)).intValue());
    }

    private JSONObject post(String path, JSONObject body) throws Exception {
        JSONObject h = new JSONObject();
        h.put("Content-Type", "application/json");
        JSONObject r = Net.request(null, "POST", "https://" + hub.host + ":" + hub.https + path, h, body.toString(), 6000, pem);
        if (r.has("error")) throw new java.io.IOException(r.optString("message"));
        if (r.optInt("status") != 200) return null;
        return new JSONObject(r.optString("body"));
    }

    /** One step: introduce ourselves, or ask whether the PC has agreed. Call it every second or two. */
    void step() {
        try {
            if (id == null) {
                if ("declined".equals(state) && !want) return;
                hello();
                return;
            }
            JSONObject q = new JSONObject();
            q.put("id", id);
            q.put("secret", secret);
            q.put("want", want);
            JSONObject r = post("/api/pair/poll", q);
            String s = r == null ? "gone" : r.optString("state");
            if ("gone".equals(s)) { // e.g. TaskBridge on the PC was restarted: start again
                id = null;
                state = "found";
            } else if ("declined".equals(s)) {
                id = null;
                want = false;
                state = s;
            } else if ("connected".equals(s)) {
                key = r.optString("key");
                state = key.isEmpty() ? "found" : s;
            } else {
                state = s;
            }
        } catch (Exception e) {
            // We hear the PC but can't open a connection to it: that's its firewall.
            if (!Finder.open(hub.host, hub.https, 1500, Net.via)) state = "blocked";
        }
    }

    private void hello() throws Exception {
        if (pem == null) {
            byte[] raw = Net.download("http://" + hub.host + ":" + hub.http + "/ca.crt", 4000);
            if (!Net.sha256Hex(Net.parseCert(raw).getEncoded()).equals(hub.fp)) throw new java.io.IOException("other certificate");
            pem = new String(raw, Store.UTF8);
        }
        byte[] rnd = new byte[16];
        new SecureRandom().nextBytes(rnd);
        StringBuilder nonce = new StringBuilder();
        for (byte b : rnd) nonce.append(String.format(Locale.US, "%02x", b & 0xff));
        JSONObject q = new JSONObject();
        q.put("device", device);
        q.put("name", name);
        q.put("commit", commitment(nonce.toString(), hub.fp, device));
        JSONObject r = post("/api/pair/request", q);
        if (r == null) return; // busy; try again next time
        JSONObject v = new JSONObject();
        v.put("id", r.getString("id"));
        v.put("secret", r.getString("secret"));
        v.put("nonce", nonce.toString());
        JSONObject ok = post("/api/pair/reveal", v);
        if (ok == null || !ok.optBoolean("ok")) return;
        number = matchNumber(hub.fp, nonce.toString(), r.getString("nonce"), device);
        id = r.getString("id");
        secret = r.getString("secret");
        state = want ? "waiting" : "available";
    }
}
