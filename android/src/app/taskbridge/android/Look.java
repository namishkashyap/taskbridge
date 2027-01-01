package app.taskbridge.android;

import org.json.JSONObject;

import android.app.Activity;
import android.content.Context;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.View;
import android.view.Window;

/** The colours chosen in the page (web/look.js), for what the page does not draw: the system bars and the widget. */
final class Look {
    static final int BRAND = 0xFF8E2F2A;
    final int ground, box, text, muted, accent, ink;
    final boolean night;

    /** A missing or broken colour falls back to the brand's, so the widget can always be read. */
    Look(JSONObject o) {
        int[] c = new int[6];
        String[] names = {"ground", "box", "text", "muted", "accent", "ink"};
        boolean ok = o != null;
        for (int i = 0; i < 6 && ok; i++) {
            String v = o.optString(names[i]);
            ok = v.matches("#[0-9A-Fa-f]{6}");
            if (ok) c[i] = 0xFF000000 | Integer.parseInt(v.substring(1), 16);
        }
        if (!ok) c = new int[] {0xFFECE7DD, 0xFFFFFDF8, 0xFF24211D, 0xFF615E5A, 0xFFA5352E, 0xFFFFFFFF};
        ground = c[0];
        box = c[1];
        text = c[2];
        muted = c[3];
        accent = c[4];
        ink = c[5];
        night = ok && o.optBoolean("night");
    }

    static Look saved(Context c) {
        try {
            return new Look(new JSONObject(Store.prefs(c).getString(Store.LOOK, "")));
        } catch (Exception e) {
            return new Look(null);
        }
    }

    /** Has the page chosen colours yet? Until then the window keeps those of the app's theme. */
    static boolean known(Context c) {
        return Store.prefs(c).contains(Store.LOOK);
    }

    void wear(Activity a, View page) {
        Window w = a.getWindow();
        w.setBackgroundDrawable(new ColorDrawable(ground));
        page.setBackgroundColor(ground);
        w.setStatusBarColor(ground);
        boolean darkButtons = Build.VERSION.SDK_INT >= 26; // before that the navigation buttons are always white
        w.setNavigationBarColor(night || darkButtons ? ground : 0xFF000000);
        View d = w.getDecorView();
        int f = d.getSystemUiVisibility() & ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10);
        if (!night) f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (darkButtons ? 0x10 /* LIGHT_NAVIGATION_BAR */ : 0);
        d.setSystemUiVisibility(f);
    }
}
