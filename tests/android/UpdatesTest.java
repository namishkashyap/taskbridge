package app.taskbridge.android;

import java.util.Arrays;

import org.json.JSONObject;

/** Which new version is taken (Versions.java). */
public final class UpdatesTest {
    private static int checks;

    private static void same(String what, Object want, Object got) {
        checks++;
        if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError(what + ": " + got + ", not " + want);
    }

    private static JSONObject list(String version, String url) throws Exception {
        return new JSONObject().put("version", version).put("notes", "n").put("files", new JSONObject().put("android", new JSONObject()
                .put("url", url).put("size", 5).put("sha256", new String(new char[64]).replace('\0', 'a'))));
    }

    private static String pick(String current, JSONObject... lists) throws Exception {
        JSONObject f = Versions.pick(Arrays.asList(lists), current, "https://x/releases");
        return f == null ? "none" : f.getString("version");
    }

    public static void main(String[] a) throws Exception {
        String[] up = {"1.8.0", "1.9.0-beta.1", "1.9.0-beta.12", "1.9.0", "1.9.1-beta.1", "1.10.0", "2.0.0"};
        for (int i = 1; i < up.length; i++) same(up[i], true, Versions.order(up[i]) > Versions.order(up[i - 1]));
        for (String bad : new String[] {"", "1.9", "1.9.0-rc.1", "v1.9.0", null}) same("not a version", 0, Versions.order(bad));
        String ok = "https://x/releases/download/v/a.apk";
        same("newer", "1.9.1", pick("1.9.0", list("1.9.1", ok)));
        same("same", "none", pick("1.9.0", list("1.9.0", ok)));
        same("no way back", "none", pick("1.9.1-beta.2", list("1.9.0", ok)));
        same("the newest of both", "1.9.1", pick("1.9.0", list("1.9.1", ok), list("1.9.1-beta.3", ok)));
        same("beta is newer", "1.9.2-beta.1", pick("1.9.0", list("1.9.1", ok), list("1.9.2-beta.1", ok)));
        same("another address", "none", pick("1.9.0", list("1.9.1", "https://evil/releases/download/a.apk")));
        same("a way around", "none", pick("1.9.0", list("1.9.1", "https://x/releases/download/../../b.apk")));
        same("no file for the phone", "none", pick("1.9.0", new JSONObject().put("version", "1.9.1")));
        same("lists of stable", 1, Versions.feeds("b", "stable").size());
        same("lists of beta", 2, Versions.feeds("b", "beta").size());
        System.out.println("UpdatesTest: " + checks + " checks passed");
    }
}
