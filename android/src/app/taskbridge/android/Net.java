package app.taskbridge.android;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Iterator;
import java.util.Locale;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

import org.json.JSONArray;
import org.json.JSONObject;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Network;
import android.net.Uri;

/**
 * Talks to the hub on your PC. HTTPS is trusted only through the PC's own certificate authority,
 * which the app pins when it is paired (by fingerprint from the PC's QR code), so no certificate has
 * to be installed on the phone and no other certificate is accepted. Only home-network addresses
 * are allowed.
 */
final class Net {
    static final int DEFAULT_HTTP = 8765;
    static final int DEFAULT_HTTPS = 8766;

    /** The Wi-Fi, when there is one (set by Nearby.useWifi): home addresses are reached through it, not mobile data. */
    static volatile Network network;
    static volatile Finder.Via via;

    private static String cachedPem;
    private static SSLSocketFactory cachedFactory;

    private Net() {
    }

    /** Result of one request, as JSON for the page: {status, body} or {error, message}. */
    static JSONObject ok(int status, String body) {
        JSONObject o = new JSONObject();
        try {
            o.put("status", status);
            o.put("body", body);
        } catch (Exception ignored) {
        }
        return o;
    }

    static JSONObject fail(String error, String message) {
        JSONObject o = new JSONObject();
        try {
            o.put("error", error);
            o.put("message", message);
            o.put("ok", false);
        } catch (Exception ignored) {
        }
        return o;
    }

    /** 10/8, 172.16/12, 192.168/16, 100.64/10 (Tailscale), 127/8, localhost and *.local. */
    static boolean isHomeNetworkHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.US);
        if (h.equals("localhost") || h.endsWith(".local")) return true;
        String[] p = h.split("\\.");
        if (p.length != 4) return false;
        int[] n = new int[4];
        try {
            for (int i = 0; i < 4; i++) {
                n[i] = Integer.parseInt(p[i]);
                if (n[i] < 0 || n[i] > 255) return false;
            }
        } catch (NumberFormatException e) {
            return false;
        }
        return n[0] == 10 || n[0] == 127 || (n[0] == 172 && n[1] >= 16 && n[1] <= 31)
                || (n[0] == 192 && n[1] == 168) || (n[0] == 100 && n[1] >= 64 && n[1] <= 127);
    }

    static X509Certificate parseCert(byte[] data) throws CertificateException {
        CertificateFactory cf = CertificateFactory.getInstance("X.509");
        return (X509Certificate) cf.generateCertificate(new ByteArrayInputStream(data));
    }

    static String sha256Hex(byte[] data) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.US, "%02x", b & 0xff));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    static SSLSocketFactory factoryFor(String pem) throws Exception {
        synchronized (Net.class) {
            if (pem.equals(cachedPem) && cachedFactory != null) return cachedFactory;
        }
        X509Certificate ca = parseCert(pem.getBytes(Store.UTF8));
        KeyStore ks = KeyStore.getInstance(KeyStore.getDefaultType());
        ks.load(null, null);
        ks.setCertificateEntry("taskbridge-ca", ca);
        TrustManagerFactory tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tmf.init(ks);
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, tmf.getTrustManagers(), null);
        SSLSocketFactory f = ctx.getSocketFactory();
        synchronized (Net.class) {
            cachedPem = pem;
            cachedFactory = f;
        }
        return f;
    }

    private static HttpURLConnection open(URL u) throws IOException {
        Network n = network;
        boolean local = "127.0.0.1".equals(u.getHost()) || "localhost".equals(u.getHost());
        return (HttpURLConnection) (n == null || local ? u.openConnection(Proxy.NO_PROXY) : n.openConnection(u, Proxy.NO_PROXY));
    }

    /** One HTTP(S) request to the PC. pemOverride: trust this CA instead of the stored one (while pairing). */
    static JSONObject request(Context c, String method, String url, JSONObject headers, String body,
                              int timeoutMs, String pemOverride) {
        HttpURLConnection conn = null;
        try {
            URL u = new URL(url);
            String scheme = u.getProtocol();
            if (!"http".equals(scheme) && !"https".equals(scheme)) return fail("blocked", "Only http and https are allowed.");
            if (!isHomeNetworkHost(u.getHost())) {
                return fail("blocked", "Task String only connects to a PC on your home network (an address like 192.168.x.x).");
            }
            conn = open(u);
            if (conn instanceof HttpsURLConnection) {
                String pem = pemOverride != null ? pemOverride : Store.prefs(c).getString(Store.CA_PEM, "");
                if (pem.isEmpty()) {
                    return fail("untrusted", "This phone isn't paired with your PC yet. On the PC, open Settings → Connect your phone and scan the QR code.");
                }
                ((HttpsURLConnection) conn).setSSLSocketFactory(factoryFor(pem));
            }
            int t = Math.max(1000, Math.min(timeoutMs, 30000));
            conn.setConnectTimeout(Math.min(t, 6000));
            conn.setReadTimeout(t);
            conn.setUseCaches(false);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod(method);
            if (headers != null) {
                Iterator<String> it = headers.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    conn.setRequestProperty(k, headers.optString(k));
                }
            }
            if (body != null && !body.isEmpty() && !"GET".equals(method)) {
                byte[] b = body.getBytes(Store.UTF8);
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(b.length);
                OutputStream out = conn.getOutputStream();
                out.write(b);
                out.close();
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = in == null ? "" : new String(Store.readAll(in), Store.UTF8);
            return ok(status, text);
        } catch (SocketTimeoutException e) {
            return fail("timeout", "Your PC did not answer in time.");
        } catch (SSLException e) {
            return fail("untrusted", "Your PC's security certificate doesn't match the one this phone was paired with. "
                    + "Pair again: on the PC open Settings → Connect your phone and scan the QR code.");
        } catch (IOException e) {
            return fail("network", "Can't reach your PC.");
        } catch (Exception e) {
            return fail("network", "Can't reach your PC (" + e.getClass().getSimpleName() + ").");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    static byte[] download(String url, int timeoutMs) throws IOException {
        HttpURLConnection conn = open(new URL(url));
        try {
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(false);
            if (conn.getResponseCode() != 200) throw new IOException("HTTP " + conn.getResponseCode());
            return Store.readAll(conn.getInputStream());
        } finally {
            conn.disconnect();
        }
    }

    /**
     * Pair with a PC. fp = expected CA fingerprint from the QR code / setup link, or null when the user
     * typed the address (then the certificate is trusted on first use).
     * Returns {ok:true, server, key, name} or {ok:false, message}.
     */
    static JSONObject pair(Context c, String host, int httpsPort, int httpPort, String key, String fp, String name) {
        if (!isHomeNetworkHost(host)) {
            return fail("blocked", "That doesn't look like a home-network address. Use the address shown on your PC, like 192.168.1.20.");
        }
        String pem;
        try {
            byte[] raw = download("http://" + host + ":" + httpPort + "/ca.crt", 8000);
            X509Certificate ca = parseCert(raw);
            String got = sha256Hex(ca.getEncoded());
            if (fp != null && !fp.isEmpty() && !fp.equalsIgnoreCase(got)) {
                return fail("mismatch", "Your PC's certificate didn't match the QR code, so the app did not connect. "
                        + "Make sure the phone is on your own Wi-Fi and try again.");
            }
            pem = new String(raw, Store.UTF8);
            if (!pem.contains("BEGIN CERTIFICATE")) {
                pem = "-----BEGIN CERTIFICATE-----\n" + android.util.Base64.encodeToString(ca.getEncoded(), android.util.Base64.DEFAULT)
                        + "-----END CERTIFICATE-----\n";
            }
            fp = got;
        } catch (Exception e) {
            return fail("network", "Can't reach your PC at " + host + ". Is Task String running there, and is this phone on the same Wi-Fi?");
        }
        String server = "https://" + host + ":" + httpsPort;
        JSONObject h = new JSONObject();
        try {
            h.put("X-TaskBridge-Key", key);
        } catch (Exception ignored) {
        }
        JSONObject r = request(c, "GET", server + "/api/ping", h, null, 8000, pem);
        if (r.has("error")) return r;
        try {
            JSONObject ping = new JSONObject(r.optString("body"));
            if (!ping.optBoolean("paired")) {
                return fail("badkey", "Your PC didn't accept that pairing code. Check the code under Settings → Connect your phone on the PC.");
            }
            if (name == null || name.isEmpty()) name = ping.optString("name");
        } catch (Exception e) {
            return fail("network", "That address answered, but it isn't Task String.");
        }
        return save(c, pem, fp, server, key, name);
    }

    /** Remember the PC. Returns {ok, server, key, name} for the page. */
    static JSONObject save(Context c, String pem, String fp, String server, String key, String name) {
        SharedPreferences.Editor ed = Store.prefs(c).edit();
        ed.putString(Store.CA_PEM, pem).putString(Store.CA_FP, fp).putString(Store.SERVER, server).putString(Store.KEY, key);
        ed.apply();
        JSONObject out = new JSONObject();
        try {
            out.put("ok", true);
            out.put("server", server);
            out.put("key", key);
            out.put("name", name == null ? "" : name);
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Pair from taskbridge://pair?host=&port=&http=&key=&fp=&name= */
    static JSONObject pairFromLink(Context c, Uri uri) {
        String host = uri.getQueryParameter("host");
        String key = uri.getQueryParameter("key");
        String fp = uri.getQueryParameter("fp");
        if (host == null || key == null || fp == null || !fp.matches("[0-9a-fA-F]{64}")) {
            return fail("badlink", "That pairing link is incomplete. Scan the QR code on your PC again.");
        }
        return pair(c, host, port(uri.getQueryParameter("port"), DEFAULT_HTTPS), port(uri.getQueryParameter("http"), DEFAULT_HTTP),
                key, fp, uri.getQueryParameter("name"));
    }

    /** Pair from a typed address: "192.168.1.20", or "192.168.1.20:8766" (the HTTPS port). */
    static JSONObject pairTyped(Context c, String input, String key) {
        String s = input.trim().replaceFirst("^[a-zA-Z]+://", "");
        int slash = s.indexOf('/');
        if (slash >= 0) s = s.substring(0, slash);
        int https = DEFAULT_HTTPS;
        int http = DEFAULT_HTTP;
        int colon = s.lastIndexOf(':');
        if (colon > 0) {
            https = port(s.substring(colon + 1), DEFAULT_HTTPS);
            http = https - 1;
            s = s.substring(0, colon);
        }
        return pair(c, s, https, http, key, null, null);
    }

    static int port(String s, int dflt) {
        try {
            int p = Integer.parseInt(s);
            return p > 0 && p < 65536 ? p : dflt;
        } catch (Exception e) {
            return dflt;
        }
    }

    /** Sends this phone's tasks (the PC keeps the newer version of each) and returns all of the PC's, or null. */
    static JSONArray syncAll(Context c, JSONArray mine) {
        SharedPreferences p = Store.prefs(c);
        String server = p.getString(Store.SERVER, "");
        String key = p.getString(Store.KEY, "");
        if (server.isEmpty() || key.isEmpty()) return null;
        try {
            JSONObject h = new JSONObject();
            h.put("X-TaskBridge-Key", key);
            h.put("Content-Type", "application/json");
            JSONObject body = new JSONObject();
            body.put("deviceId", Nearby.deviceId(c));
            body.put("deviceName", Nearby.deviceName(c));
            body.put("since", 0);
            body.put("changes", mine);
            JSONObject r = request(c, "POST", server + "/api/sync", h, body.toString(), 5000, null);
            if (r.optInt("status") != 200) return null;
            return new JSONObject(r.optString("body")).optJSONArray("tasks");
        } catch (Exception e) {
            return null;
        }
    }

    /** Texts other devices sent to this phone; null when the PC can't be reached or has an older version. */
    static JSONArray sent(Context c) {
        SharedPreferences p = Store.prefs(c);
        try {
            JSONObject h = new JSONObject().put("X-TaskBridge-Key", p.getString(Store.KEY, "")).put("Content-Type", "application/json");
            JSONObject body = new JSONObject().put("deviceId", Nearby.deviceId(c)).put("deviceName", Nearby.deviceName(c));
            JSONObject r = request(c, "POST", p.getString(Store.SERVER, "") + "/api/live", h, body.toString(), 5000, null);
            return r.optInt("status") == 200 ? new JSONObject(r.optString("body")).optJSONArray("texts") : null;
        } catch (Exception e) {
            return null;
        }
    }
}
