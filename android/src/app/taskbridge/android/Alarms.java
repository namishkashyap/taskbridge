package app.taskbridge.android;

import java.util.Calendar;
import java.util.Date;
import java.util.Iterator;

import org.json.JSONException;
import org.json.JSONObject;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.text.format.DateFormat;

/** The alarms (morning brief, reminders, midnight widget refresh) and the notifications. */
final class Alarms {
    static final String ACTION_BRIEF = "app.taskbridge.android.BRIEF";
    static final String ACTION_MIDNIGHT = "app.taskbridge.android.MIDNIGHT";
    static final String ACTION_REMIND = "app.taskbridge.android.REMIND";
    static final String ACTION_DONE = "app.taskbridge.android.DONE";
    static final String ACTION_LATER = "app.taskbridge.android.LATER";
    static final String CHANNEL = "brief";
    static final String CHANNEL_REMIND = "remind";
    static final String CHANNEL_CONNECT = "connect";
    static final String CHANNEL_SENT = "sent";
    private static final int IMMUTABLE = 0x04000000; // PendingIntent.FLAG_IMMUTABLE

    private Alarms() {
    }

    private static PendingIntent broadcast(Context c, String action, int code) {
        Intent i = new Intent(c, BriefReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE);
    }

    static boolean briefOn(SharedPreferences p) {
        return p.getBoolean(Store.BRIEF_HUB, true) && p.getBoolean(Store.BRIEF_LOCAL, true);
    }

    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        SharedPreferences p = Store.prefs(c);
        PendingIntent brief = broadcast(c, ACTION_BRIEF, 10);
        if (briefOn(p)) {
            long at = Brief.nextBriefAt(p.getString(Store.BRIEF_TIME, "10:00"), p.getString(Store.BRIEF_LAST, ""), System.currentTimeMillis());
            setOnTime(am, at, brief);
        } else {
            am.cancel(brief);
        }
        remind(c);
        // Refresh the widget just after midnight, when "today" changes.
        Calendar mid = Calendar.getInstance();
        mid.add(Calendar.DAY_OF_MONTH, 1);
        mid.set(Calendar.HOUR_OF_DAY, 0);
        mid.set(Calendar.MINUTE, 1);
        mid.set(Calendar.SECOND, 0);
        am.set(AlarmManager.RTC, mid.getTimeInMillis(), broadcast(c, ACTION_MIDNIGHT, 11));
    }

    /** Shows the reminders that are due and sets the alarm for the next one. */
    static void remind(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = broadcast(c, ACTION_REMIND, 12);
        long next = showDue(c);
        if (next > 0) setOnTime(am, next, pi);
        else am.cancel(pi);
    }

    /**
     * The brief should arrive at the minute it was set for. Android treats ordinary alarms as
     * "inexact" and may deliver them much later (up to an hour late on Android 12+, more before),
     * so use an exact alarm whenever Android allows it: always before Android 12, with
     * USE_EXACT_ALARM from Android 13, and with SCHEDULE_EXACT_ALARM (granted by default) on 12.
     */
    static void setOnTime(AlarmManager am, long at, PendingIntent pi) {
        if (canExact(am)) {
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                return;
            } catch (SecurityException notAllowed) {
                // fall through to the inexact alarm
            }
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }

    static boolean canExact(AlarmManager am) {
        if (Build.VERSION.SDK_INT < 31) return true;
        try {
            return (Boolean) AlarmManager.class.getMethod("canScheduleExactAlarms").invoke(am);
        } catch (Exception e) {
            return false;
        }
    }

    /** Notification.Builder with a channel on Android 8+ (made through reflection: built against API 23). */
    @SuppressWarnings("deprecation")
    private static Notification.Builder builder(Context c, NotificationManager nm, String id, int title, int text, int importance) {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                Class<?> ch = Class.forName("android.app.NotificationChannel");
                Object channel = ch.getConstructor(String.class, CharSequence.class, int.class)
                        .newInstance(id, c.getString(title), importance);
                ch.getMethod("setDescription", String.class).invoke(channel, c.getString(text));
                NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(nm, channel);
                return Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(c, id);
            } catch (Exception ignored) {
                // fall back below
            }
        }
        return new Notification.Builder(c);
    }

    static void showBrief(Context c, Brief b) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE);
        String body = b.lines.isEmpty() ? b.summary() : b.summary() + "\n" + b.text(10);
        Notification n = builder(c, nm, CHANNEL, R.string.channel_brief, R.string.channel_brief_desc, 3 /* IMPORTANCE_DEFAULT */)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(Look.BRAND)
                .setContentTitle(b.isEmpty() ? "Good morning · nothing due today" : "Good morning · your tasks for today")
                .setContentText(b.summary())
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setShowWhen(true)
                .build();
        nm.notify(1, n);
    }

    private static JSONObject read(SharedPreferences p, String key) {
        try {
            return new JSONObject(p.getString(key, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** Shows what is due and returns when to wake up again (0: nothing planned). */
    private static synchronized long showDue(Context c) {
        SharedPreferences p = Store.prefs(c);
        long now = System.currentTimeMillis();
        if (!p.getBoolean(Store.REMIND, true)) {
            JSONObject shown = read(p, Store.REMIND_SHOWN);
            for (Iterator<String> it = shown.keys(); it.hasNext();) hideReminder(c, it.next());
            p.edit().remove(Store.REMIND_SHOWN).remove(Store.REMIND_LATER).remove(Store.REMIND_SINCE).apply();
            return 0;
        }
        long since = p.getLong(Store.REMIND_SINCE, 0);
        if (since == 0) since = now;
        try {
            JSONObject shown = read(p, Store.REMIND_SHOWN);
            JSONObject later = read(p, Store.REMIND_LATER);
            Reminders.Plan plan = Reminders.plan(Store.loadTasks(c), shown, later, since, now, Store.today());
            p.edit().putLong(Store.REMIND_SINCE, since).putString(Store.REMIND_SHOWN, shown.toString())
                    .putString(Store.REMIND_LATER, later.toString()).commit();
            for (String id : plan.hide) hideReminder(c, id);
            for (JSONObject t : plan.show) showReminder(c, t);
            return plan.next;
        } catch (JSONException e) {
            return 0;
        }
    }

    /** "In 10 minutes" */
    static synchronized void remindLater(Context c, String id) {
        SharedPreferences p = Store.prefs(c);
        try {
            p.edit().putString(Store.REMIND_LATER, read(p, Store.REMIND_LATER).put(id, System.currentTimeMillis() + Reminders.SNOOZE).toString()).commit();
        } catch (JSONException ignored) {
        }
        hideReminder(c, id);
    }

    /** An intent of its own for every task: the address is what tells them apart. */
    private static Intent about(Context c, Class<?> to, String action, String id) {
        return new Intent(c, to).setAction(action).setData(Uri.fromParts("task", id, null)).putExtra("id", id);
    }

    @SuppressWarnings("deprecation")
    static void showReminder(Context c, JSONObject t) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        String id = Brief.str(t, "id");
        String when = Brief.str(t, "time");
        try {
            when = DateFormat.getTimeFormat(c).format(new Date(Reminders.at(Store.today(), when)));
        } catch (RuntimeException ignored) {
            // as written
        }
        String notes = Brief.str(t, "notes").trim();
        String body = notes.isEmpty() ? when : when + " \u00B7 " + notes;
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE;
        Intent open = about(c, MainActivity.class, MainActivity.ACTION_TASK, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        nm.notify(id, 3, builder(c, nm, CHANNEL_REMIND, R.string.channel_remind, R.string.channel_remind_desc, 4 /* IMPORTANCE_HIGH */)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(Look.BRAND)
                .setContentTitle(Brief.str(t, "title"))
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setContentIntent(PendingIntent.getActivity(c, 3, open, flags))
                .addAction(new Notification.Action.Builder(null, c.getString(R.string.done),
                        PendingIntent.getBroadcast(c, 13, about(c, BriefReceiver.class, ACTION_DONE, id), flags)).build())
                .addAction(new Notification.Action.Builder(null, c.getString(R.string.later),
                        PendingIntent.getBroadcast(c, 14, about(c, BriefReceiver.class, ACTION_LATER, id), flags)).build())
                .setAutoCancel(true)
                .setShowWhen(true)
                .build());
    }

    static void hideReminder(Context c, String id) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(id, 3);
    }

    /** "DESKTOP-1 is available": a PC with TaskBridge is on this Wi-Fi. */
    /** A text or link another device sent to this phone. */
    static void showSent(Context c, String id, String from, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        Notification.Builder b = builder(c, nm, CHANNEL_SENT, R.string.channel_sent, R.string.channel_sent_desc, 3)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(Look.BRAND)
                .setContentTitle("From " + from)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(PendingIntent.getActivity(c, 4, open, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE))
                .setAutoCancel(true);
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("https?://[^\\s<>\"]+").matcher(text);
        if (m.find()) {
            Intent link = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(m.group())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            b.addAction(new Notification.Action.Builder(null, c.getString(R.string.open_link),
                    PendingIntent.getActivity(c, id.hashCode(), link, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE)).build());
        }
        nm.notify(id, 4, b.build());
    }

    /** The page shows them now. */
    static void clearSent(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications())
            if (n.getId() == 4) nm.cancel(n.getTag(), 4);
    }

    /** "Task String 1.9.1 is ready": the phone must be asked first, or the app is in use. */
    static void showUpdate(Context c, String version) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class).setAction(MainActivity.ACTION_UPDATE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        nm.notify(5, builder(c, nm, "update", R.string.channel_update, R.string.channel_update_desc, 2 /* IMPORTANCE_LOW */)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(Look.BRAND)
                .setContentTitle("Task String " + version + " is ready")
                .setContentText("Tap to update.")
                .setContentIntent(PendingIntent.getActivity(c, 5, open, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE))
                .setAutoCancel(true)
                .build());
    }

    static void showFound(Context c, String pc) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        nm.notify(2, builder(c, nm, CHANNEL_CONNECT, R.string.channel_connect, R.string.channel_connect_desc, 3)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(Look.BRAND)
                .setContentTitle(pc + " is available")
                .setContentText("Tap to connect this phone to your PC.")
                .setContentIntent(PendingIntent.getActivity(c, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE))
                .setAutoCancel(true)
                .build());
    }
}
