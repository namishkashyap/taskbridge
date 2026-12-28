package app.taskbridge.android;

import java.util.Arrays;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The app's own discovery and pairing code against a real hub (started by tests/nearby_live.py):
 * args = discovery port, http port, https port, pairing code the hub should hand out.
 */
public final class NearbyTest {
    private static int passed;

    private static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        passed++;
        System.out.println("  ok  " + what);
    }

    private static JSONObject local(int http, String method, String path, String key, String body) throws Exception {
        JSONObject h = new JSONObject();
        h.put("Content-Type", "application/json");
        if (key != null) h.put("X-TaskBridge-Key", key);
        return new JSONObject(Net.request(null, method, "http://localhost:" + http + path, h, body, 5000, null).getString("body"));
    }

    private static void answer(int http, String key, String id, boolean yes) throws Exception {
        local(http, "POST", "/api/nearby/answer", key, "{\"id\":\"" + id + "\",\"accept\":" + yes + "}");
    }

    public static void main(String[] a) throws Exception {
        int udp = Integer.parseInt(a[0]);
        int http = Integer.parseInt(a[1]);
        String key = a[3];
        long t0 = System.currentTimeMillis();
        Map<String, Finder.Hub> hubs = Finder.ask("phone-test-1", "Pixel 8", udp, 4000, null, null, Arrays.asList("127.0.0.1"));
        check(hubs.size() == 1, "found the PC by asking the network: " + hubs.size());
        Finder.Hub hub = hubs.values().iterator().next();
        check(hub.https == Integer.parseInt(a[2]) && hub.http == http && hub.fp.startsWith(hub.id), "with its ports and certificate id");
        long t1 = System.currentTimeMillis();
        check(Finder.ask("phone-test-1", "Pixel 8", udp, 4000, hub.id, null, Arrays.asList("127.0.0.1")).containsKey(hub.id)
                && System.currentTimeMillis() - t1 < 1500, "finds a known PC again at once");
        check(Finder.hello("127.0.0.1", http).id.equals(hub.id), "and by knocking on its address (scan)");
        check(Finder.hello("127.0.0.1", http + 7) == null, "nothing there: no PC");
        hub.host = "127.0.0.1";

        // Phone first, then PC
        PairSession s = new PairSession(hub, "phone-test-1", "Pixel 8");
        s.step();
        check("available".equals(s.state) && s.number.matches("\\d{4}"), "introduced itself: " + s.state + " " + s.number);
        JSONObject p = local(http, "GET", "/api/nearby", null, null).getJSONArray("phones").getJSONObject(0);
        check(p.getString("name").equals("Pixel 8") && p.getString("code").equals(s.number), "the PC shows the phone with the same number");
        s.step();
        check("available".equals(s.state) && s.key == null, "nothing happens until somebody presses Connect");
        s.want = true;
        s.step();
        check("waiting".equals(s.state) && s.key == null, "phone pressed Connect: still no code without the PC");
        answer(http, key, p.getString("id"), true);
        s.step();
        check("connected".equals(s.state) && key.equals(s.key), "PC pressed Connect: connected, the pairing code came by itself");
        JSONObject h = new JSONObject();
        h.put("X-TaskBridge-Key", s.key);
        h.put("Content-Type", "application/json");
        JSONObject r = Net.request(null, "POST", "https://127.0.0.1:" + hub.https + "/api/sync", h,
                new JSONObject().put("deviceId", "phone-test-1").put("deviceName", "Pixel 8").put("since", 0).put("changes", new JSONArray()).toString(), 5000, s.pem);
        check(r.optInt("status") == 200, "and a sync with it works");

        // PC first; "Not now"; a wrong certificate
        s = new PairSession(hub, "phone-test-2", "Galaxy");
        s.step();
        JSONArray ph = local(http, "GET", "/api/nearby", null, null).getJSONArray("phones");
        String id = null;
        for (int i = 0; i < ph.length(); i++) if (ph.getJSONObject(i).getString("name").equals("Galaxy")) id = ph.getJSONObject(i).getString("id");
        answer(http, key, id, true);
        s.step();
        check("approved".equals(s.state) && s.key == null, "PC first: the phone still has to agree");
        s.want = true;
        s.step();
        check("connected".equals(s.state), "then the phone: connected");
        s = new PairSession(hub, "phone-test-3", "Stranger");
        s.step();
        ph = local(http, "GET", "/api/nearby", null, null).getJSONArray("phones");
        for (int i = 0; i < ph.length(); i++) if (ph.getJSONObject(i).getString("name").equals("Stranger")) id = ph.getJSONObject(i).getString("id");
        s.want = true;
        answer(http, key, id, false);
        s.step();
        check("declined".equals(s.state) && s.key == null && !s.want, "Not now on the PC: declined, no code");
        s.step();
        check("declined".equals(s.state), "and it doesn't ask again by itself");
        Finder.Hub fake = Finder.Hub.from(new JSONObject().put("fp", hub.fp.replace(hub.fp.charAt(0), hub.fp.charAt(0) == 'a' ? 'b' : 'a'))
                .put("http", http).put("https", hub.https), "127.0.0.1");
        s = new PairSession(fake, "phone-test-4", "Pixel 8");
        s.step();
        check("found".equals(s.state) && s.number.isEmpty(), "a certificate that differs from the announced one is refused");
        fake.https = http + 9;
        s.step();
        check("blocked".equals(s.state), "a PC that is heard but can't be reached is reported as blocked");
        check(Finder.Hub.from(new JSONObject().put("fp", hub.fp), "8.8.8.8") == null, "answers from outside the home network are ignored");
        System.out.println("Discovery and pairing against a real hub passed (" + passed + " checks, " + (System.currentTimeMillis() - t0) + " ms).");
    }
}
