package app.taskbridge.android;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONException;
import org.json.JSONObject;

/** Which new version of the app to take (the same rules as hub/updates.py). Free of Android, for tests/android/UpdatesTest.java. */
final class Versions {
    private static final Pattern VERSION = Pattern.compile("(\\d{1,4})\\.(\\d{1,2})\\.(\\d{1,2})(?:-beta\\.(\\d{1,3}))?");

    private Versions() {
    }

    /** One number to compare versions with (0: not a version). 1.9.0-beta.3 comes before 1.9.0. */
    static long order(String version) {
        Matcher m = VERSION.matcher(version == null ? "" : version);
        if (!m.matches()) return 0;
        long beta = m.group(4) == null ? 999 : Long.parseLong(m.group(4));
        return ((Long.parseLong(m.group(1)) * 100 + Long.parseLong(m.group(2))) * 100 + Long.parseLong(m.group(3))) * 1000 + beta;
    }

    static List<String> feeds(String base, String channel) {
        List<String> urls = new ArrayList<String>();
        urls.add(base + "/latest/download/update.json");
        if ("beta".equals(channel)) urls.add(base + "/download/beta/update.json");
        return urls;
    }

    /** The newest version in the lists that is newer than this one, as {version, notes, url, size, sha256}, or null. */
    static JSONObject pick(List<JSONObject> lists, String current, String base) throws JSONException {
        JSONObject best = null;
        for (JSONObject l : lists) {
            long v = order(l.optString("version"));
            JSONObject files = l.optJSONObject("files");
            JSONObject f = files == null ? null : files.optJSONObject("android");
            if (f == null || v <= order(current) || (best != null && v <= order(best.optString("version")))) continue;
            String url = f.optString("url");
            long size = f.optLong("size");
            if (!url.startsWith(base + "/download/") || url.contains("..") || size <= 0 || size > 500000000L
                    || !f.optString("sha256").matches("[0-9a-f]{64}")) continue;
            String notes = l.optString("notes");
            best = new JSONObject().put("version", l.optString("version")).put("notes", notes.length() > 300 ? notes.substring(0, 300) : notes)
                    .put("url", url).put("size", size).put("sha256", f.optString("sha256"));
        }
        return best;
    }
}
