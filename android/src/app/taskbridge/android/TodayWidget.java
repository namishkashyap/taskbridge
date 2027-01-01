package app.taskbridge.android;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Home-screen widget: today's summary and tasks, with a + button to add one. */
public final class TodayWidget extends AppWidgetProvider {
    static final String ACTION_ADD = "app.taskbridge.android.ADD";
    private static final int IMMUTABLE = 0x04000000; // PendingIntent.FLAG_IMMUTABLE

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, views(context));
    }

    static void updateAll(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            int[] ids = m.getAppWidgetIds(new ComponentName(c, TodayWidget.class));
            if (ids != null && ids.length > 0) m.updateAppWidget(ids, views(c));
        } catch (Exception ignored) {
            // no widget host
        }
    }

    static RemoteViews views(Context c) {
        Brief b = Brief.build(Store.loadTasks(c), Store.today());
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
        Look k = Look.saved(c);
        v.setInt(R.id.w_ground, "setColorFilter", k.box);
        v.setInt(R.id.w_say_ground, "setColorFilter", k.accent);
        v.setInt(R.id.w_say_icon, "setColorFilter", k.ink);
        for (int id : new int[] {R.id.w_title, R.id.w_add, R.id.w_lines}) v.setTextColor(id, k.text);
        v.setTextColor(R.id.w_summary, k.muted);
        v.setTextViewText(R.id.w_title, "Today \u00B7 " + new SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(new Date()));
        v.setTextViewText(R.id.w_summary, b.summary());
        v.setTextViewText(R.id.w_lines, b.lines.isEmpty()
                ? (b.pending > 0 ? "Nothing due today. Tap to see your pending tasks." : "Nothing due today. Tap + to add a task.")
                : b.text(7));

        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 20, open, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE));
        Intent add = new Intent(c, MainActivity.class).setAction(ACTION_ADD).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.w_add, PendingIntent.getActivity(c, 21, add, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE));
        Intent say = new Intent(c, MainActivity.class).setAction(MainActivity.ACTION_SAY).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.w_say, PendingIntent.getActivity(c, 22, say, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE));
        return v;
    }
}
