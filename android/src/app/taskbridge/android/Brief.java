package app.taskbridge.android;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Today's summary for the widget and the morning notification.
 * Same rules as the hub's brief_text() and the app's Today view. Plain Java + org.json only,
 * so it can be unit-tested without Android (tests/android/BriefTest.java).
 */
final class Brief {
    final int dueToday;
    final int doing;
    final int overdue;
    final int pending;
    final List<String> lines = new ArrayList<String>();

    private Brief(int dueToday, int doing, int overdue, int pending) {
        this.dueToday = dueToday;
        this.doing = doing;
        this.overdue = overdue;
        this.pending = pending;
    }

    /** A JSON field as a string, or "" when missing or null (Android and desktop org.json differ here). */
    static String str(JSONObject o, String k) {
        return o == null || o.isNull(k) ? "" : String.valueOf(o.opt(k));
    }

    private static final Comparator<JSONObject> BY_TIME = new Comparator<JSONObject>() {
        @Override
        public int compare(JSONObject a, JSONObject b) {
            String ta = str(a, "time").isEmpty() ? "99:99" : str(a, "time");
            String tb = str(b, "time").isEmpty() ? "99:99" : str(b, "time");
            int c = ta.compareTo(tb);
            if (c != 0) return c;
            int pa = "high".equals(str(a, "priority")) ? 0 : 1;
            int pb = "high".equals(str(b, "priority")) ? 0 : 1;
            if (pa != pb) return pa - pb;
            return Long.compare(a.optLong("createdAt"), b.optLong("createdAt"));
        }
    };

    private static final Comparator<JSONObject> BY_DUE = new Comparator<JSONObject>() {
        @Override
        public int compare(JSONObject a, JSONObject b) {
            int c = str(a, "due").compareTo(str(b, "due"));
            return c != 0 ? c : BY_TIME.compare(a, b);
        }
    };

    /** @param today local date as YYYY-MM-DD */
    static Brief build(JSONArray tasks, String today) {
        List<JSONObject> doing = new ArrayList<JSONObject>();
        List<JSONObject> overdue = new ArrayList<JSONObject>();
        List<JSONObject> due = new ArrayList<JSONObject>();
        int pending = 0;
        for (int i = 0; tasks != null && i < tasks.length(); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null || t.optBoolean("deleted") || "done".equals(str(t, "status"))) continue;
            String d = str(t, "due");
            if ("doing".equals(str(t, "status"))) doing.add(t);
            else if (d.isEmpty()) pending++;
            else if (d.compareTo(today) < 0) overdue.add(t);
            else if (d.equals(today)) due.add(t);
        }
        Collections.sort(doing, BY_TIME);
        Collections.sort(overdue, BY_DUE);
        Collections.sort(due, BY_TIME);
        Brief b = new Brief(due.size(), doing.size(), overdue.size(), pending);
        for (JSONObject t : doing) b.lines.add("\u25B6 " + str(t, "title"));
        for (JSONObject t : overdue) {
            String d = str(t, "due");
            b.lines.add("\u26A0 " + str(t, "title") + " (was due " + (d.length() >= 10 ? d.substring(5) : d) + ")");
        }
        for (JSONObject t : due) {
            String tm = str(t, "time");
            b.lines.add("\u2022 " + (tm.isEmpty() ? "" : tm + "  ") + str(t, "title"));
        }
        return b;
    }

    boolean isEmpty() {
        return dueToday + doing + overdue + pending == 0;
    }

    /** "2 due today · 1 in progress · 1 overdue · 3 pending" (zero counts left out). */
    String summary() {
        List<String> parts = new ArrayList<String>();
        if (dueToday > 0) parts.add(dueToday + " due today");
        if (doing > 0) parts.add(doing + " in progress");
        if (overdue > 0) parts.add(overdue + " overdue");
        if (pending > 0) parts.add(pending + " pending");
        if (parts.isEmpty()) return "Nothing due today";
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (sb.length() > 0) sb.append(" \u00B7 ");
            sb.append(p);
        }
        return sb.toString();
    }

    /** Up to max lines, plus "+ N more". */
    String text(int max) {
        StringBuilder sb = new StringBuilder();
        int n = Math.min(max, lines.size());
        for (int i = 0; i < n; i++) {
            if (i > 0) sb.append('\n');
            sb.append(lines.get(i));
        }
        if (lines.size() > n) sb.append('\n').append("+ ").append(lines.size() - n).append(" more");
        return sb.toString();
    }

    /**
     * When the next brief should be shown. Like the hub: once a day at the brief time; if the phone
     * was off or asleep then, up to 3 hours late; otherwise the next day.
     */
    static long nextBriefAt(String hhmm, String lastShown, long now) {
        int h = 10;
        int m = 0;
        try {
            String[] p = hhmm.split(":");
            h = Integer.parseInt(p[0]);
            m = Integer.parseInt(p[1]);
        } catch (Exception ignored) {
            // keep 10:00
        }
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(now);
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.getTime());
        cal.set(Calendar.HOUR_OF_DAY, h);
        cal.set(Calendar.MINUTE, m);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long target = cal.getTimeInMillis();
        boolean shownToday = today.equals(lastShown);
        if (!shownToday && now >= target && now - target < 3 * 3600 * 1000L) return now + 5000;
        if (shownToday || now >= target) cal.add(Calendar.DAY_OF_MONTH, 1);
        return cal.getTimeInMillis();
    }

    /** Is a newer than b? Same rule as the hub: (updatedAt, device). */
    static boolean newer(JSONObject a, JSONObject b) {
        long ua = a.optLong("updatedAt");
        long ub = b.optLong("updatedAt");
        if (ua != ub) return ua > ub;
        return str(a, "device").compareTo(str(b, "device")) > 0;
    }

    /** Newest version of every task from both lists. */
    static JSONArray merge(JSONArray a, JSONArray b) {
        Map<String, JSONObject> byId = new HashMap<String, JSONObject>();
        List<String> order = new ArrayList<String>();
        JSONArray[] all = {a, b};
        for (JSONArray list : all) {
            for (int i = 0; list != null && i < list.length(); i++) {
                JSONObject t = list.optJSONObject(i);
                if (t == null) continue;
                String id = str(t, "id");
                if (id.isEmpty()) continue;
                JSONObject cur = byId.get(id);
                if (cur == null) order.add(id);
                if (cur == null || newer(t, cur)) byId.put(id, t);
            }
        }
        JSONArray out = new JSONArray();
        for (String id : order) out.put(byId.get(id));
        return out;
    }
}
