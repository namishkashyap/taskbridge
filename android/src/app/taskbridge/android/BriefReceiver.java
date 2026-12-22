package app.taskbridge.android;

import org.json.JSONArray;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Shows the morning brief; refreshes the widget at midnight; re-schedules after reboot, update or clock change. */
public final class BriefReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        final String action = intent.getAction();
        final PendingResult done = goAsync();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (Alarms.ACTION_BRIEF.equals(action)) brief(c);
                    TodayWidget.updateAll(c);
                } catch (Exception ignored) {
                    // never crash in the background
                } finally {
                    Alarms.schedule(c);
                    done.finish();
                }
            }
        }, "brief").start();
    }

    private static void brief(Context c) {
        SharedPreferences p = Store.prefs(c);
        String today = Store.today();
        if (!Alarms.briefOn(p) || today.equals(p.getString(Store.BRIEF_LAST, ""))) return;
        JSONArray tasks = Store.loadTasks(c);
        // On home Wi-Fi, get the latest from the PC first, so tasks added there since you last opened the app show up.
        JSONArray fresh = Net.pullAll(c);
        if (fresh != null) {
            tasks = Brief.merge(tasks, fresh);
            Store.saveTasks(c, tasks.toString());
        }
        p.edit().putString(Store.BRIEF_LAST, today).apply();
        Alarms.showBrief(c, Brief.build(tasks, today));
    }
}
