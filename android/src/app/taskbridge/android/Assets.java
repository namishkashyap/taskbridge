package app.taskbridge.android;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import android.content.Context;
import android.webkit.WebResourceResponse;

/**
 * Serves the bundled app (assets/web/, the same files the PC's hub serves) at
 * https://appassets.androidplatform.net/ so the page gets a secure origin and its own storage.
 */
final class Assets {
    static final String HOST = "appassets.androidplatform.net";
    static final String START_URL = "https://" + HOST + "/index.html";

    // The page never talks to the network itself; the app does that (see Net).
    private static final String CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            + "script-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

    private Assets() {
    }

    private static String mime(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        return "application/octet-stream";
    }

    static boolean has(Context c, String file) {
        try {
            c.getAssets().open("web/" + file).close();
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    static WebResourceResponse serve(Context c, String path) {
        String rel = path == null || path.equals("/") || path.isEmpty() ? "index.html" : path.replaceFirst("^/+", "");
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-cache");
        headers.put("X-Content-Type-Options", "nosniff");
        if (rel.contains("..") || rel.contains("\\")) return error(403, "Forbidden", headers);
        String type = mime(rel);
        if (type.equals("text/html")) headers.put("Content-Security-Policy", CSP);
        try {
            InputStream in = c.getAssets().open("web/" + rel);
            boolean text = type.startsWith("text/") || type.equals("image/svg+xml") || type.equals("application/json");
            return new WebResourceResponse(type, text ? "utf-8" : null, 200, "OK", headers, in);
        } catch (IOException e) {
            return error(404, "Not Found", headers);
        }
    }

    static WebResourceResponse error(int code, String reason, Map<String, String> headers) {
        return new WebResourceResponse("text/plain", "utf-8", code, reason, headers, new ByteArrayInputStream(new byte[0]));
    }
}
