package app.taskbridge.android;

import org.json.JSONArray;
import org.json.JSONException;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Shows the morning brief and reminders, and does what their buttons say; refreshes the widget at midnight; re-schedules after reboot, update or clock change. */
public final class BriefReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        final String action = intent.getAction();
        final String id = intent.getStringExtra("id");
        final PendingResult done = goAsync();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (Alarms.ACTION_BRIEF.equals(action)) brief(c);
                    if (Alarms.ACTION_LATER.equals(action) && id != null) Alarms.remindLater(c, id);
                    if (Alarms.ACTION_DONE.equals(action) && id != null) done(c, id);
                    if (Alarms.ACTION_REMIND.equals(action)) {
                        Alarms.remind(c); // on time first; then ask the PC, which may know that it is done already
                        if (!Store.prefs(c).getString(Store.KEY, "").isEmpty()) SyncJob.syncTasks(c);
                    }
                    TodayWidget.updateAll(c);
                } catch (Exception ignored) {
                    // never crash in the background
                } finally {
                    Alarms.schedule(c);
                    SyncJob.schedule(c);
                    done.finish();
                }
            }
        }, "brief").start();
    }

    private static void done(Context c, String id) throws JSONException {
        Alarms.hideReminder(c, id);
        JSONArray changed;
        synchronized (Store.class) {
            changed = Repeat.done(Store.loadTasks(c), id, System.currentTimeMillis(), Nearby.deviceId(c));
            if (changed.length() == 0) return;
            Store.change(c, changed);
        }
        MainActivity.tellPage("changed");
        TodayWidget.updateAll(c);
        Alarms.remind(c); // the next one, before the PC is asked: that can take a while
        if (!Store.prefs(c).getString(Store.KEY, "").isEmpty()) SyncJob.syncTasks(c);
    }

    private static void brief(Context c) {
        SharedPreferences p = Store.prefs(c);
        String today = Store.today();
        if (!Alarms.briefOn(p) || today.equals(p.getString(Store.BRIEF_LAST, ""))) return;
        // On home Wi-Fi, get the latest from the PC first, so tasks added there since you last opened the app show up.
        if (!p.getString(Store.KEY, "").isEmpty()) SyncJob.syncTasks(c);
        JSONArray tasks = Store.loadTasks(c);
        p.edit().putString(Store.BRIEF_LAST, today).apply();
        Alarms.showBrief(c, Brief.build(tasks, today));
    }
}
