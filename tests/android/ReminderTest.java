package app.taskbridge.android;

import java.io.FileInputStream;

import org.json.JSONArray;
import org.json.JSONObject;

/** JVM tests for repeating tasks (Repeat) and for when the phone reminds (Reminders.plan). */
public final class ReminderTest {
    private static int passed;

    private static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        passed++;
    }

    private static JSONObject task(String id, String due, String time, String repeat, long updatedAt) throws Exception {
        return new JSONObject().put("id", id).put("title", id).put("notes", "").put("status", "todo").put("priority", "normal")
                .put("due", due).put("time", time == null ? JSONObject.NULL : time).put("repeat", repeat == null ? JSONObject.NULL : repeat)
                .put("startedAt", JSONObject.NULL).put("doneAt", JSONObject.NULL)
                .put("createdAt", updatedAt).put("updatedAt", updatedAt).put("deleted", false).put("device", "pc");
    }

    private static String ids(java.util.List<JSONObject> l) {
        StringBuilder b = new StringBuilder();
        for (JSONObject t : l) b.append(Brief.str(t, "id")).append(' ');
        return b.toString().trim();
    }

    public static void main(String[] args) throws Exception {
        // The next day: the same cases as the page and String Wall
        JSONArray cases = new JSONObject(new String(Store.readAll(new FileInputStream(args[0])), Store.UTF8)).getJSONArray("cases");
        for (int i = 0; i < cases.length(); i++) {
            JSONArray k = cases.getJSONArray(i);
            String got = Repeat.after(k.getString(0), k.getString(1), k.getString(2));
            check((k.isNull(3) ? "null" : k.getString(3)).equals(String.valueOf(got)), k + " -> " + got);
        }

        // Done from a notification
        final String day = "2026-12-14"; // a Monday
        final long eight = Reminders.at(day, "08:00");
        JSONArray all = new JSONArray().put(task("gym", day, "08:00", "1w", 5)).put(task("once", day, "09:00", null, 5));
        JSONArray c = Repeat.done(all, "gym", eight + 60000, "phone");
        check(c.length() == 2, "a repeating task and its next one");
        check("done".equals(c.getJSONObject(0).getString("status")) && c.getJSONObject(0).getLong("doneAt") == eight + 60000, "done");
        JSONObject n = c.getJSONObject(1);
        check("gym~20261221".equals(n.getString("id")) && "2026-12-21".equals(n.getString("due")) && "todo".equals(n.getString("status"))
                && n.isNull("doneAt") && "1w".equals(n.getString("repeat")) && "08:00".equals(n.getString("time")), "next one: " + n);
        check(all.getJSONObject(0).getString("status").equals("todo"), "the list itself is not touched");
        check(Repeat.done(new JSONArray().put(n), n.getString("id"), eight, "phone").getJSONObject(1).getString("id").equals("gym~20261228"), "the series keeps its name");
        check(Repeat.done(all, "once", eight, "phone").length() == 1, "no next one without a repeat");
        check(Repeat.done(all, "nobody", eight, "phone").length() == 0, "unknown task");
        check(Repeat.done(new JSONArray().put(c.getJSONObject(0)), "gym", eight, "phone").length() == 0, "already done");
        check(Repeat.done(new JSONArray().put(all.getJSONObject(0)).put(n), "gym", eight, "phone").length() == 1, "the next one is there already");

        // When to remind
        JSONObject shown = new JSONObject();
        JSONObject later = new JSONObject();
        Reminders.Plan p = Reminders.plan(all, shown, later, 1, eight - 1000, day);
        check(p.show.isEmpty() && p.next == eight, "before: wait for 8:00");
        p = Reminders.plan(all, shown, later, 1, eight, day);
        check("gym".equals(ids(p.show)) && p.next == Reminders.at(day, "09:00"), "8:00: gym, then wait for 9:00");
        p = Reminders.plan(all, shown, later, 1, eight + 5000, day);
        check(p.show.isEmpty(), "only once");
        later.put("gym", eight + 600000);
        p = Reminders.plan(all, shown, later, 1, eight + 6000, day);
        check(p.show.isEmpty() && p.next == eight + 600000, "in 10 minutes");
        p = Reminders.plan(all, shown, later, 1, eight + 600000, day);
        check("gym".equals(ids(p.show)) && later.length() == 0, "again after 10 minutes");
        p = Reminders.plan(all, shown, later, 1, eight + 610000, day);
        check(p.show.isEmpty(), "and then not again");
        all.getJSONObject(0).put("status", "done");
        p = Reminders.plan(all, shown, later, 1, eight + 620000, day);
        check(p.hide.size() == 1 && "gym".equals(p.hide.get(0)) && shown.length() == 0, "done elsewhere: the notification goes");
        all.getJSONObject(0).put("status", "todo");

        long nine = Reminders.at(day, "09:00");
        check(Reminders.plan(all, new JSONObject(), new JSONObject(), nine + 1000, nine + 2000, day).show.isEmpty(), "nothing from before reminders were on");
        check(Reminders.plan(all, new JSONObject(), new JSONObject(), 1, nine + 7 * 3600000L, day).show.isEmpty(), "too late to be of use");
        check(ids(Reminders.plan(all, new JSONObject(), new JSONObject(), 1, nine + 3600000L, day).show).equals("gym once"), "phone was off for an hour");
        JSONArray written = new JSONArray().put(task("lunch", day, "12:00", null, Reminders.at(day, "15:00")));
        check(Reminders.plan(written, new JSONObject(), new JSONObject(), 1, Reminders.at(day, "15:01"), day).show.isEmpty(), "written down after its time");
        JSONArray bad = new JSONArray().put(task("no time", day, null, null, 5)).put(task("odd", day, "25:99", null, 5)).put(task("odd day", "soon", "10:00", null, 5));
        p = Reminders.plan(bad, new JSONObject(), new JSONObject(), 1, nine, day);
        check(p.show.isEmpty() && p.next == 0, "no time, no reminder");
        check(Reminders.plan(null, new JSONObject(), new JSONObject(), 1, nine, day).next == 0, "no tasks");

        // Medicine every day, not ticked off yesterday: today it still reminds
        JSONArray daily = new JSONArray().put(task("medicine", "2026-12-13", "08:00", "1d", 5));
        shown = new JSONObject().put("medicine", Reminders.at("2026-12-13", "08:00"));
        p = Reminders.plan(daily, shown, new JSONObject(), 1, eight - 3600000, day);
        check(p.next == eight && p.hide.size() == 1, "yesterday's goes, today's is planned");
        p = Reminders.plan(daily, shown, new JSONObject(), 1, eight, day);
        check("medicine".equals(ids(p.show)) && p.next == Reminders.at("2026-12-15", "08:00"), "reminds today, and tomorrow is planned");
        // moved to another day
        daily.getJSONObject(0).put("due", "2026-12-20");
        p = Reminders.plan(daily, shown, new JSONObject(), 1, eight + 1000, day);
        check(p.hide.size() == 1 && p.next == Reminders.at("2026-12-20", "08:00"), "moved to a later day");

        System.out.println("Reminder tests passed (" + passed + " checks).");
    }
}
