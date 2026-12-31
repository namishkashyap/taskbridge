package app.taskbridge.android;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Iterator;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders at a task's time, made by the phone itself: they need neither the PC nor the internet.
 * plan() decides (plain Java, tests/android/ReminderTest.java); Alarms.remind() shows, takes back and sets the next alarm.
 */
final class Reminders {
    static final long SNOOZE = 10 * 60 * 1000L;
    /** The phone was off: a reminder may still come this much later, then it is no use any more. */
    static final long LATE = 6 * 3600 * 1000L;

    /** Task ids to show now, ids whose notification no longer fits, and when to look again (0: never). */
    static final class Plan {
        final List<JSONObject> show = new ArrayList<JSONObject>();
        final List<String> hide = new ArrayList<String>();
        long next;
    }

    private Reminders() {
    }

    static long at(String ymd, String hm) {
        Calendar c = Repeat.day(ymd);
        c.set(Calendar.HOUR_OF_DAY, Integer.parseInt(hm.substring(0, 2)));
        c.set(Calendar.MINUTE, Integer.parseInt(hm.substring(3, 5)));
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /**
     * @param shown   task id -> the moment it was reminded for (changed here)
     * @param snoozed task id -> when to remind again (changed here)
     * @param since   reminders before this moment are not made up for (when they were turned on)
     */
    static Plan plan(JSONArray tasks, JSONObject shown, JSONObject snoozed, long since, long now, String today) throws JSONException {
        Plan p = new Plan();
        for (int i = 0; tasks != null && i < tasks.length(); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null) continue;
            String id = Brief.str(t, "id");
            String time = Brief.str(t, "time");
            boolean open = !t.optBoolean("deleted") && !"done".equals(Brief.str(t, "status"))
                    && Brief.str(t, "due").matches("\\d{4}-\\d{2}-\\d{2}") && time.matches("([01]\\d|2[0-3]):[0-5]\\d");
            long own = open ? at(Repeat.upcoming(t, today), time) : 0;
            if (shown.has(id) && (!open || own > now)) { // finished, taken away or moved to later
                shown.remove(id);
                snoozed.remove(id);
                p.hide.add(id);
            }
            if (!open) {
                snoozed.remove(id);
                continue;
            }
            long at = snoozed.has(id) ? snoozed.optLong(id) : own;
            if (at > now) {
                if (p.next == 0 || at < p.next) p.next = at;
                continue;
            }
            // Written down after its time ("lunch at 12", at 3): nothing to remind of.
            boolean fresh = snoozed.has(id) || at >= since && t.optLong("updatedAt") <= at && shown.optLong(id) != at;
            if (fresh && now - at < LATE) {
                p.show.add(t);
                shown.put(id, own);
            }
            snoozed.remove(id);
            // The next day of a repeating task that is still not done
            String next = Repeat.after(Brief.str(t, "repeat"), Brief.str(t, "due"), today);
            if (next != null) {
                long then = at(next, time);
                if (p.next == 0 || then < p.next) p.next = then;
            }
        }
        List<String> lost = new ArrayList<String>(); // the task itself is gone from this phone
        for (Iterator<String> it = shown.keys(); it.hasNext();) {
            String id = it.next();
            if (Repeat.find(tasks, id) == null) lost.add(id);
        }
        for (String id : lost) {
            shown.remove(id);
            snoozed.remove(id);
            p.hide.add(id);
        }
        return p;
    }
}
