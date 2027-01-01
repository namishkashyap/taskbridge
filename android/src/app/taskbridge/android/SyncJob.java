package app.taskbridge.android;

import java.util.Map;

import org.json.JSONArray;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.wifi.WifiManager;

/**
 * Runs by itself about every 15 minutes (does nothing without Wi-Fi or another local network), also when the app is closed.
 * Paired: syncs with the PC, so the widget and the PC are up to date. Not paired: if a PC is found,
 * shows "... is available" (once a day per PC). A second job looks for a new version of the app (Updates.java).
 */
public final class SyncJob extends JobService {
    private static final int ID = 20, UPDATE = 21;
    private volatile Thread worker;     // of the sync; an update is not broken off

    static void schedule(Context c) {
        try {
            JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            boolean sync = false, update = false; // keep their rhythm
            for (JobInfo j : js.getAllPendingJobs()) {
                sync |= j.getId() == ID;
                update |= j.getId() == UPDATE;
            }
            if (!update) js.schedule(new JobInfo.Builder(UPDATE, new ComponentName(c, SyncJob.class))
                    .setPeriodic(6 * 3600 * 1000L)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED)
                    .setPersisted(true)
                    .build());
            if (!sync) js.schedule(new JobInfo.Builder(ID, new ComponentName(c, SyncJob.class))
                    .setPeriodic(15 * 60 * 1000L)
                    // No network condition: Android would then wait for a network with internet, and a
                    // home network without internet is fine for us. work() checks for a local network.
                    .setPersisted(true)
                    .build());
        } catch (Exception e) {
            android.util.Log.w("TaskBridge", "background sync not scheduled", e);
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (params.getJobId() == UPDATE) Updates.background(getApplicationContext());
                    else work(getApplicationContext());
                } catch (Exception e) {
                    android.util.Log.w("TaskBridge", "background sync failed", e);
                }
                jobFinished(params, false);
            }
        }, "sync-job");
        if (params.getJobId() == ID) worker = t;
        t.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        Thread t = worker;
        if (t != null && params.getJobId() == ID) t.interrupt();
        return false; // the next round comes anyway
    }

    static void work(Context c) {
        if (Finder.lanAddresses().isEmpty()) return; // mobile data only: the PC can't be reached
        SharedPreferences p = Store.prefs(c);
        if (!p.getString(Store.KEY, "").isEmpty()) {
            if (syncTasks(c)) {
                TodayWidget.updateAll(c);
                Alarms.remind(c);
                showSent(c);
            }
            return;
        }
        if (p.getBoolean(Store.ALONE, false)) return;
        WifiManager.MulticastLock lock = Nearby.lock(c);
        try {
            Map<String, Finder.Hub> hubs = Finder.ask(Nearby.deviceId(c), Nearby.deviceName(c), Finder.PORT, 3000, null, Nearby.useWifi(c), null);
            for (Finder.Hub h : hubs.values()) {
                String mark = Store.today() + h.id;
                if (mark.equals(p.getString(Store.TOLD_PC, ""))) continue;
                p.edit().putString(Store.TOLD_PC, mark).apply();
                Alarms.showFound(c, h.name);
                break;
            }
        } finally {
            if (lock != null) lock.release();
        }
    }

    /** Texts from other devices, each told of once. */
    static void showSent(Context c) {
        JSONArray texts = Net.sent(c);
        if (texts == null) return;
        SharedPreferences p = Store.prefs(c);
        String seen = p.getString(Store.SENT_SEEN, "");
        StringBuilder now = new StringBuilder();
        for (int i = 0; i < texts.length(); i++) {
            org.json.JSONObject t = texts.optJSONObject(i);
            if (t == null || !t.optString("id").matches("[0-9a-f]{1,64}")) continue;
            now.append(t.optString("id")).append(' ');
            if (!seen.contains(t.optString("id"))) Alarms.showSent(c, t.optString("id"), t.optString("name"), t.optString("text"));
        }
        p.edit().putString(Store.SENT_SEEN, now.toString()).apply();
    }

    /** Exchange tasks with the PC and keep the result for the widget and the brief. */
    static boolean syncTasks(Context c) {
        Nearby.useWifi(c);
        JSONArray mine = Store.loadTasks(c);
        JSONArray fresh = Net.syncAll(c, mine);
        if (fresh == null && Nearby.refind(c, false).has("server")) fresh = Net.syncAll(c, mine);
        if (fresh == null) return false;
        Store.mergeTasks(c, fresh);
        return true;
    }
}
