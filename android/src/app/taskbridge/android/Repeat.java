package app.taskbridge.android;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Repeating tasks: the same rule as web/parser.js (repeatAfter) and web/app.js (carryOn), for "Done" on a reminder.
 * Plain Java + org.json only (tests/android/ReminderTest.java, with the shared cases in tests/repeat.json).
 */
final class Repeat {
    private static final Pattern RULE = Pattern.compile("w([0-6]{1,7})|([1-9]\\d?)([dwmy])(\\d{1,2})?");

    private Repeat() {
    }

    static Calendar day(String ymd) {
        // Noon: a day stays the same day when the clocks change.
        return new GregorianCalendar(Integer.parseInt(ymd.substring(0, 4)), Integer.parseInt(ymd.substring(5, 7)) - 1,
                Integer.parseInt(ymd.substring(8, 10)), 12, 0, 0);
    }

    static String ymd(Calendar c) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.getTime());
    }

    private static Calendar dayIn(int year, int month, int day) {
        Calendar c = new GregorianCalendar(year, month, 1, 12, 0, 0);
        c.set(Calendar.DAY_OF_MONTH, Math.min(day, c.getActualMaximum(Calendar.DAY_OF_MONTH)));
        return c;
    }

    /** The first day of the series after `after`, or null when it does not repeat. */
    static String after(String repeat, String due, String after) {
        Matcher m = RULE.matcher(repeat);
        if (!m.matches() || !due.matches("\\d{4}-\\d{2}-\\d{2}")) return null;
        Calendar from = day(due);
        if (m.group(1) != null) {
            Calendar d = day(after.compareTo(due) > 0 ? after : due);
            for (int i = 0; i < 7; i++) {
                d.add(Calendar.DAY_OF_MONTH, 1);
                if (m.group(1).indexOf('0' + d.get(Calendar.DAY_OF_WEEK) - 1) >= 0) return ymd(d);
            }
        }
        int n = Integer.parseInt(m.group(2));
        char unit = m.group(3).charAt(0);
        if (unit == 'd' || unit == 'w') {
            int step = unit == 'w' ? n * 7 : n;
            long gone = Math.round((day(after).getTimeInMillis() - from.getTimeInMillis()) / 86400000.0);
            from.add(Calendar.DAY_OF_MONTH, (int) (step * (gone < 0 ? 1 : gone / step + 1)));
            return ymd(from);
        }
        int day = m.group(4) == null ? from.get(Calendar.DAY_OF_MONTH) : Integer.parseInt(m.group(4));
        int months = unit == 'y' ? n * 12 : n;
        if (day < 1 || !ymd(dayIn(from.get(Calendar.YEAR), from.get(Calendar.MONTH), day)).equals(due)) day = from.get(Calendar.DAY_OF_MONTH);
        for (int i = 1; i < 2000; i++) {
            String d = ymd(dayIn(from.get(Calendar.YEAR), from.get(Calendar.MONTH) + months * i, day));
            if (d.compareTo(after) > 0 && d.compareTo(due) > 0) return d;
        }
        return null;
    }

    /** The day a task is up for on or after `today`: an unfinished repeating task still comes up on its next days. */
    static String upcoming(JSONObject t, String today) {
        String due = Brief.str(t, "due");
        if (due.isEmpty() || due.compareTo(today) >= 0) return due;
        Calendar eve = day(today);
        eve.add(Calendar.DAY_OF_MONTH, -1);
        String next = after(Brief.str(t, "repeat"), due, ymd(eve));
        return next == null ? due : next;
    }

    /** Marks a task done. Returns what changed: the task, and the next one when it repeats. Empty: nothing to do. */
    static JSONArray done(JSONArray tasks, String id, long now, String device) throws JSONException {
        JSONArray out = new JSONArray();
        JSONObject t = find(tasks, id);
        if (t == null || t.optBoolean("deleted") || "done".equals(Brief.str(t, "status"))) return out;
        long at = Math.max(now, t.optLong("updatedAt") + 1);
        out.put(new JSONObject(t.toString()).put("status", "done").put("doneAt", now).put("updatedAt", at).put("device", device));
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(now));
        String due = Brief.str(t, "due");
        String next = after(Brief.str(t, "repeat"), due, today.compareTo(due) > 0 ? today : due);
        if (next == null) return out;
        String nextId = id.split("~")[0] + "~" + next.replace("-", "");
        JSONObject old = find(tasks, nextId);
        if (old != null && !old.optBoolean("deleted")) return out;
        out.put(new JSONObject(t.toString()).put("id", nextId).put("due", next).put("status", "todo")
                .put("startedAt", JSONObject.NULL).put("doneAt", JSONObject.NULL).put("createdAt", at)
                .put("updatedAt", old == null ? at : Math.max(at, old.optLong("updatedAt") + 1)).put("deleted", false).put("device", device));
        return out;
    }

    static JSONObject find(JSONArray tasks, String id) {
        for (int i = 0; tasks != null && i < tasks.length(); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t != null && Brief.str(t, "id").equals(id)) return t;
        }
        return null;
    }
}
