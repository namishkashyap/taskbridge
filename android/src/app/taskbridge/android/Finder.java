package app.taskbridge.android;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.json.JSONObject;

/**
 * Finds PCs running TaskBridge on this network (the other half is hub/nearby.py).
 * Plain Java, so tests/android/ can run it against a real hub without a phone.
 */
final class Finder {
    static final int PORT = 8767;

    /** One PC. */
    static final class Hub {
        String id;
        String name;
        String host;
        String fp;
        int http;
        int https;

        /** From the PC's message; null when it isn't one. The address is where the message came from. */
        static Hub from(JSONObject o, String host) {
            if (o == null || !Net.isHomeNetworkHost(host)) return null;
            Hub h = new Hub();
            h.fp = Brief.str(o, "fp").toLowerCase(Locale.US);
            if (!h.fp.matches("[0-9a-f]{64}")) return null;
            h.id = h.fp.substring(0, 16);
            h.name = Brief.str(o, "name").replaceAll("[^\\p{L}\\p{N} ._-]", "").trim();
            if (h.name.isEmpty()) h.name = "PC";
            if (h.name.length() > 40) h.name = h.name.substring(0, 40);
            h.host = host;
            h.http = Net.port(Brief.str(o, "http"), Net.DEFAULT_HTTP);
            h.https = Net.port(Brief.str(o, "https"), Net.DEFAULT_HTTPS);
            return h;
        }
    }

    /** Lets the app send through the Wi-Fi even when mobile data is the phone's main connection. */
    interface Via {
        void bind(DatagramSocket s) throws IOException;

        void bind(Socket s) throws IOException;
    }

    private Finder() {
    }

    /** This device's own home-network addresses with their broadcast addresses. */
    static List<InterfaceAddress> lanAddresses() {
        List<InterfaceAddress> out = new ArrayList<InterfaceAddress>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint()) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses()) {
                    if (a.getBroadcast() != null && Net.isHomeNetworkHost(a.getAddress().getHostAddress())) out.add(a);
                }
            }
        } catch (IOException e) {
            // no network
        }
        return out;
    }

    /**
     * Ask the whole network and collect answers for ms milliseconds. Also hears PCs that announce
     * themselves. Stops early once wantId answered (null: listen the whole time).
     */
    static Map<String, Hub> ask(String myId, String myName, int port, int ms, String wantId, Via via, List<String> extra) {
        Map<String, Hub> found = new LinkedHashMap<String, Hub>();
        DatagramSocket s = null;
        try {
            try {
                s = new DatagramSocket(null);
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(port)); // announcements arrive on this port
            } catch (IOException inUse) {
                if (s != null) s.close();
                s = new DatagramSocket();
            }
            s.setBroadcast(true);
            if (via != null) via.bind(s);
            JSONObject who = new JSONObject();
            who.put("tb", 1);
            who.put("t", "who");
            who.put("id", myId);
            who.put("name", myName);
            byte[] msg = who.toString().getBytes(Store.UTF8);
            List<String> targets = new ArrayList<String>();
            for (InterfaceAddress a : lanAddresses()) targets.add(a.getBroadcast().getHostAddress());
            targets.add("255.255.255.255");
            if (extra != null) targets.addAll(extra);

            long end = System.currentTimeMillis() + ms;
            long again = 0;
            byte[] buf = new byte[2048];
            while (System.currentTimeMillis() < end) {
                if (System.currentTimeMillis() >= again) { // Wi-Fi may lose a broadcast: repeat it
                    again = System.currentTimeMillis() + 500;
                    for (String t : targets) {
                        try {
                            s.send(new DatagramPacket(msg, msg.length, InetAddress.getByName(t), port));
                        } catch (IOException e) {
                            // this interface can't; the others may
                        }
                    }
                }
                s.setSoTimeout((int) Math.max(20, Math.min(end, again) - System.currentTimeMillis()));
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try {
                    s.receive(p);
                    JSONObject o = new JSONObject(new String(p.getData(), 0, p.getLength(), Store.UTF8));
                    if (!"hub".equals(Brief.str(o, "t"))) continue;
                    Hub h = Hub.from(o, p.getAddress().getHostAddress());
                    if (h != null) {
                        if (!found.containsKey(h.id)) found.put(h.id, h);
                        if (h.id.equals(wantId)) break;
                    }
                } catch (SocketTimeoutException e) {
                    // nobody yet
                } catch (org.json.JSONException e) {
                    // not ours
                }
            }
        } catch (Exception e) {
            // no network
        } finally {
            if (s != null) s.close();
        }
        return found;
    }

    /** Some routers drop broadcasts. Then knock on every address of the phone's own /24 network instead. */
    static Map<String, Hub> scan(final int httpPort, final Via via) {
        final Map<String, Hub> found = Collections.synchronizedMap(new LinkedHashMap<String, Hub>());
        List<InterfaceAddress> mine = lanAddresses();
        ExecutorService pool = Executors.newFixedThreadPool(48);
        for (InterfaceAddress a : mine.subList(0, Math.min(2, mine.size()))) {
            final String own = a.getAddress().getHostAddress();
            final String net = own.substring(0, own.lastIndexOf('.') + 1);
            for (int i = 1; i < 255; i++) {
                final String host = net + i;
                if (host.equals(own)) continue;
                pool.execute(new Runnable() {
                    @Override
                    public void run() {
                        if (!open(host, httpPort, 500, via)) return;
                        Hub h = hello(host, httpPort);
                        if (h != null) synchronized (found) {
                            if (!found.containsKey(h.id)) found.put(h.id, h);
                        }
                    }
                });
            }
        }
        pool.shutdown();
        try {
            pool.awaitTermination(8, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        pool.shutdownNow();
        synchronized (found) {
            return new LinkedHashMap<String, Hub>(found);
        }
    }

    static boolean open(String host, int port, int ms, Via via) {
        Socket s = new Socket();
        try {
            if (via != null) via.bind(s);
            s.connect(new InetSocketAddress(host, port), ms);
            return true;
        } catch (IOException e) {
            return false;
        } finally {
            try {
                s.close();
            } catch (IOException ignored) {
            }
        }
    }

    static Hub hello(String host, int httpPort) {
        try {
            JSONObject o = new JSONObject(new String(Net.download("http://" + host + ":" + httpPort + "/api/ping", 2000), Store.UTF8));
            return "taskbridge".equals(Brief.str(o, "app")) ? Hub.from(o.optJSONObject("hub"), host) : null;
        } catch (Exception e) {
            return null;
        }
    }
}
