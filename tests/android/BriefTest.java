package app.taskbridge.android;

import java.util.Calendar;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * JVM tests for the Android app's pure-Java logic (Brief, Net.isHomeNetworkHost).
 * Run: python3 scripts/build/build_android.py --test   (needs a JDK; downloads org.json once)
 */
public final class BriefTest {
    private static int passed;

    private static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        passed++;
    }

    private static JSONObject task(String id, String title, String status, String due, String time, long updatedAt, String device) throws Exception {
        JSONObject t = new JSONObject();
        t.put("id", id);
        t.put("title", title);
        t.put("status", status);
        t.put("due", due == null ? JSONObject.NULL : due);
        t.put("time", time == null ? JSONObject.NULL : time);
        t.put("priority", "normal");
        t.put("createdAt", updatedAt);
        t.put("updatedAt", updatedAt);
        t.put("device", device);
        return t;
    }

    private static long at(int y, int mo, int d, int h, int mi) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(y, mo - 1, d, h, mi, 0);
        return c.getTimeInMillis();
    }

    public static void main(String[] args) throws Exception {
        String today = "2026-12-22";
        JSONArray tasks = new JSONArray();
        tasks.put(task("a", "Call the bank", "todo", today, "15:00", 1, "pc"));
        tasks.put(task("b", "Send invoice", "todo", today, "09:30", 2, "pc"));
        tasks.put(task("c", "Write report", "doing", null, null, 3, "pc"));
        tasks.put(task("d", "Renew passport", "todo", "2026-12-20", null, 4, "pc"));
        tasks.put(task("e", "Buy milk", "todo", null, null, 5, "pc"));
        tasks.put(task("f", "Old thing", "done", today, null, 6, "pc"));
        JSONObject gone = task("g", "Deleted", "todo", today, null, 7, "pc");
        gone.put("deleted", true);
        tasks.put(gone);
        tasks.put(task("h", "Next week", "todo", "2026-12-29", null, 8, "pc"));

        Brief b = Brief.build(tasks, today);
        check(b.dueToday == 2 && b.doing == 1 && b.overdue == 1 && b.pending == 1, "counts " + b.summary());
        check(b.summary().equals("2 due today \u00B7 1 in progress \u00B7 1 overdue \u00B7 1 pending"), "summary " + b.summary());
        check(b.lines.size() == 4, "lines " + b.lines);
        check(b.lines.get(0).equals("\u25B6 Write report"), "doing first " + b.lines);
        check(b.lines.get(1).equals("\u26A0 Renew passport (was due 12-20)"), "then overdue " + b.lines);
        check(b.lines.get(2).equals("\u2022 09:30  Send invoice"), "then by time " + b.lines);
        check(b.lines.get(3).equals("\u2022 15:00  Call the bank"), "then by time " + b.lines);
        check(b.text(2).endsWith("+ 2 more"), "text limit " + b.text(2));
        check(!b.isEmpty(), "not empty");

        Brief none = Brief.build(new JSONArray(), today);
        check(none.isEmpty() && none.summary().equals("Nothing due today"), "empty");
        check(Brief.build(null, today).isEmpty(), "null list");

        // merge: newest (updatedAt, then device) wins, order kept, new ids added
        JSONArray local = new JSONArray();
        local.put(task("a", "Call the bank (old)", "todo", today, null, 10, "phone"));
        local.put(task("b", "Send invoice (newer here)", "todo", today, null, 30, "phone"));
        JSONArray hub = new JSONArray();
        hub.put(task("a", "Call the bank (new)", "todo", today, null, 20, "pc"));
        hub.put(task("b", "Send invoice (older)", "todo", today, null, 25, "pc"));
        hub.put(task("z", "Added on PC", "todo", today, null, 5, "pc"));
        JSONArray m = Brief.merge(local, hub);
        check(m.length() == 3, "merge size");
        check(m.getJSONObject(0).getString("title").equals("Call the bank (new)"), "hub newer wins");
        check(m.getJSONObject(1).getString("title").equals("Send invoice (newer here)"), "local newer wins");
        check(m.getJSONObject(2).getString("id").equals("z"), "new task added");
        JSONObject tieA = task("t", "A", "todo", null, null, 50, "aaa");
        JSONObject tieB = task("t", "B", "todo", null, null, 50, "bbb");
        check(Brief.newer(tieB, tieA) && !Brief.newer(tieA, tieB), "tie broken by device");

        // next brief time
        long nine = at(2026, 12, 22, 9, 0);
        check(Brief.nextBriefAt("10:00", "", nine) == at(2026, 12, 22, 10, 0), "later today");
        long elevenish = at(2026, 12, 22, 11, 15);
        check(Brief.nextBriefAt("10:00", "", elevenish) == elevenish + 5000, "missed by < 3 h: show now");
        check(Brief.nextBriefAt("10:00", "2026-12-22", elevenish) == at(2026, 12, 23, 10, 0), "already shown: tomorrow");
        long evening = at(2026, 12, 22, 18, 0);
        check(Brief.nextBriefAt("10:00", "", evening) == at(2026, 12, 23, 10, 0), "missed by > 3 h: tomorrow");
        check(Brief.nextBriefAt("bad", "", nine) == at(2026, 12, 22, 10, 0), "bad time -> 10:00");
        check(Brief.nextBriefAt("07:45", "", nine) == nine + 5000, "07:45 missed by 1 h 15: show now");
        check(Brief.nextBriefAt("05:30", "", nine) == at(2026, 12, 23, 5, 30), "05:30 missed by 3 h 30: tomorrow");

        // only home-network addresses
        String[] okHosts = {"192.168.1.20", "10.0.0.5", "172.16.0.1", "172.31.255.255", "100.64.1.2", "127.0.0.1", "localhost", "my-pc.local"};
        for (String h : okHosts) check(Net.isHomeNetworkHost(h), "allowed " + h);
        String[] badHosts = {"8.8.8.8", "172.32.0.1", "example.com", "192.169.1.1", "100.128.0.1", "1.2.3", "300.1.1.1", "", null};
        for (String h : badHosts) check(!Net.isHomeNetworkHost(h), "blocked " + h);

        System.out.println("Android logic tests passed (" + passed + " checks).");
    }
}
