package app.taskbridge.android;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.Charset;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import org.json.JSONArray;

import android.content.Context;
import android.content.SharedPreferences;

/** Small persistent state: settings and pinning in SharedPreferences, the task snapshot in a file. */
final class Store {
    static final Charset UTF8 = Charset.forName("UTF-8");

    // SharedPreferences keys
    static final String SERVER = "server";          // https://192.168.1.20:8766
    static final String KEY = "key";                // pairing code
    static final String CA_PEM = "caPem";           // the PC's certificate authority (pinned)
    static final String CA_FP = "caFp";             // its SHA-256
    static final String BRIEF_HUB = "briefHub";     // morning brief on (setting from the PC)
    static final String BRIEF_TIME = "briefTime";   // "10:00" (setting from the PC)
    static final String BRIEF_LOCAL = "briefLocal"; // show it on this phone
    static final String BRIEF_LAST = "briefLast";   // date the last brief was shown
    static final String DEVICE_ID = "deviceId";     // same as in the page
    static final String DEVICE_NAME = "deviceName"; // set in the app's settings; empty = the phone's own name
    static final String ALONE = "alone";            // "Use on this phone only": don't offer PCs
    static final String TOLD_PC = "toldPc";         // "PC found" notification: day + PC, so it comes once a day
    static final String ASKED_NOTIF = "askedNotif";

    private Store() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("taskbridge", Context.MODE_PRIVATE);
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private static File snapshotFile(Context c) {
        return new File(c.getApplicationContext().getFilesDir(), "tasks-snapshot.json");
    }

    static synchronized void saveTasks(Context c, String json) {
        File f = snapshotFile(c);
        File tmp = new File(f.getPath() + ".tmp");
        FileOutputStream out = null;
        try {
            out = new FileOutputStream(tmp);
            out.write(json.getBytes(UTF8));
            out.getFD().sync();
            out.close();
            out = null;
            if (!tmp.renameTo(f)) {
                f.delete();
                tmp.renameTo(f);
            }
        } catch (IOException e) {
            // keep the old snapshot
        } finally {
            if (out != null) {
                try {
                    out.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    static synchronized JSONArray loadTasks(Context c) {
        File f = snapshotFile(c);
        if (!f.exists()) return new JSONArray();
        try {
            return new JSONArray(new String(readAll(new FileInputStream(f)), UTF8));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static byte[] readAll(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            in.close();
        }
    }
}
