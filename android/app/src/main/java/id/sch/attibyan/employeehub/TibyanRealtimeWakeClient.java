package id.sch.attibyan.employeehub;

import android.content.Context;
import android.net.Network;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLHandshakeException;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import org.json.JSONObject;

/**
 * Pure-JDK RFC 6455 TLS WebSocket listener for zero-PII Supabase Realtime Broadcast wakeup pings.
 *
 * Keeps a single ultra-lightweight idle TCP/TLS socket open inside TibyanPushService
 * (FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING) consuming 0% CPU and 0% WakeLock while idle.
 * When any notification is dispatched anywhere in the system, a tiny opaque {"event":"wake"}
 * broadcast packet hits the Android modem/Wi-Fi radio, waking Android 14-16 immediately even
 * while in Recent Apps or locked/sleeping, triggering an authenticated TibyanNotificationPoller
 * fetch in < 500ms.
 */
public final class TibyanRealtimeWakeClient {
    private static final String SUPABASE_HOST = "gclbfgszstthdsbtwsjg.supabase.co";
    private static final int SUPABASE_PORT = 443;
    private static final String REALTIME_TOPIC = "realtime:tibyan-push-wake";
    private static final int CONNECT_TIMEOUT_MS = 8_000;
    private static final int SOCKET_READ_TIMEOUT_MS = 95_000;
    private static final long HEARTBEAT_INTERVAL_SEC = 40L;
    private static final int MAX_FRAME_BYTES = 256 * 1024;
    private static final long WAKE_POLL_COOLDOWN_MS = 4_000L;

    private static final Object LIFECYCLE_LOCK = new Object();
    private static final Object WRITE_LOCK = new Object();
    private static final Object WS_WAKELOCK_LOCK = new Object();
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private static final AtomicBoolean SHOULD_RUN = new AtomicBoolean(false);
    private static final AtomicBoolean CONNECTED = new AtomicBoolean(false);
    private static final AtomicLong LAST_WAKEUP_AT_MS = new AtomicLong(0L);
    private static final AtomicLong LAST_WAKE_POLL_DISPATCHED_MS = new AtomicLong(0L);
    private static final AtomicLong LAST_INBOUND_ELAPSED_MS = new AtomicLong(0L);
    private static final AtomicBoolean TRAILING_WAKE_PENDING = new AtomicBoolean(false);
    private static final AtomicBoolean VERIFYING_LIVENESS = new AtomicBoolean(false);
    private static final AtomicInteger REF_COUNTER = new AtomicInteger(10);

    private static volatile PowerManager.WakeLock sReconnectWakeLock = null;

    private static volatile Thread sReaderThread = null;
    private static volatile SSLSocket sActiveSocket = null;
    private static volatile OutputStream sActiveOutputStream = null;
    private static volatile Context sAppContext = null;
    private static volatile Network sPreferredNetwork = null;
    private static volatile Network sBoundSocketNetwork = null;
    private static volatile ScheduledExecutorService sHeartbeatExec = null;
    private static volatile ScheduledFuture<?> sHeartbeatFuture = null;

    private TibyanRealtimeWakeClient() {}

    public static boolean isConnected() {
        return CONNECTED.get();
    }

    public static long getLastWakeupAtMs() {
        return LAST_WAKEUP_AT_MS.get();
    }

    public static void ensureConnected(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        sAppContext = appCtx;
        if (!TibyanNotificationHelper.hasUserContextFast(appCtx)
                && TibyanNotificationHelper.readUserContext(appCtx) == null) {
            stop();
            return;
        }
        synchronized (LIFECYCLE_LOCK) {
            SHOULD_RUN.set(true);
            if (sReaderThread == null || !sReaderThread.isAlive()) {
                sReaderThread = new Thread(new Runnable() {
                    @Override
                    public void run() {
                        runReconnectLoop(appCtx);
                    }
                }, "tibyan-realtime-wake");
                sReaderThread.setDaemon(true);
                sReaderThread.start();
            }
        }
    }

    public static void onNetworkAvailable(Context context, Network network) {
        if (context == null) return;
        sPreferredNetwork = network;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
            return;
        }
        boolean socketBoundToDifferentNetwork =
                CONNECTED.get() && network != null && !network.equals(sBoundSocketNetwork);
        if (!CONNECTED.get() || socketBoundToDifferentNetwork) {
            // Interrupt any backoff sleep or dead/stale-network socket immediately so fresh network connects right away
            CONNECTED.set(false);
            closeActiveSocketQuietly();
            Thread reader = sReaderThread;
            if (reader != null && reader.isAlive()) {
                reader.interrupt();
            } else {
                ensureConnected(appCtx);
            }
        }
    }

    public static void triggerReconnectIfDisconnected(Context context) {
        if (context == null) return;
        if (!CONNECTED.get()) {
            ensureConnected(context);
            Thread reader = sReaderThread;
            if (reader != null && reader.isAlive()) {
                reader.interrupt();
            }
        }
    }

    private static void acquireReconnectWakeLock(Context context, long timeoutMs) {
        if (context == null) return;
        synchronized (WS_WAKELOCK_LOCK) {
            try {
                if (sReconnectWakeLock == null) {
                    PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                    if (pm != null) {
                        sReconnectWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tibyan:ws_reconnect_lock");
                        sReconnectWakeLock.setReferenceCounted(false);
                    }
                }
                if (sReconnectWakeLock != null) {
                    sReconnectWakeLock.acquire(Math.min(Math.max(timeoutMs, 2_000L), 15_000L));
                }
            } catch (Throwable ignored) {
            }
        }
    }

    private static void releaseReconnectWakeLock() {
        synchronized (WS_WAKELOCK_LOCK) {
            try {
                if (sReconnectWakeLock != null && sReconnectWakeLock.isHeld()) {
                    sReconnectWakeLock.release();
                }
            } catch (Throwable ignored) {
            }
        }
    }

    /**
     * Probes an existing WebSocket after Doze / screen-on / 4.5G CGNAT idle periods so silent
     * carrier NAT drops (zombie open sockets) are detected and replaced immediately.
     */
    public static void verifyLivenessOrReconnect(final Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        if (!CONNECTED.get()) {
            triggerReconnectIfDisconnected(appCtx);
            return;
        }
        long idleElapsed = SystemClock.elapsedRealtime() - LAST_INBOUND_ELAPSED_MS.get();
        if (idleElapsed < 50_000L) {
            return;
        }
        if (!VERIFYING_LIVENESS.compareAndSet(false, true)) {
            return;
        }
        TibyanPushService.runInBackground(new Runnable() {
            @Override
            public void run() {
                acquireReconnectWakeLock(appCtx, 6_000L);
                try {
                    OutputStream out = sActiveOutputStream;
                    if (!CONNECTED.get() || out == null) {
                        triggerReconnectIfDisconnected(appCtx);
                        return;
                    }
                    long beforeProbe = LAST_INBOUND_ELAPSED_MS.get();
                    try {
                        sendControlFrame(out, 0x09, new byte[]{'w', 'a', 'k', 'e'});
                        int ref = REF_COUNTER.incrementAndGet();
                        String hb = "{\"topic\":\"phoenix\",\"event\":\"heartbeat\",\"payload\":{},\"ref\":\"" + ref + "\"}";
                        sendTextFrame(out, hb);
                    } catch (Throwable writeErr) {
                        CONNECTED.set(false);
                        closeActiveSocketQuietly();
                        Thread reader = sReaderThread;
                        if (reader != null && reader.isAlive()) {
                            reader.interrupt();
                        } else {
                            ensureConnected(appCtx);
                        }
                        return;
                    }

                    try {
                        Thread.sleep(3_500L);
                    } catch (InterruptedException ignored) {
                    }

                    if (CONNECTED.get() && LAST_INBOUND_ELAPSED_MS.get() <= beforeProbe) {
                        CONNECTED.set(false);
                        closeActiveSocketQuietly();
                        Thread reader = sReaderThread;
                        if (reader != null && reader.isAlive()) {
                            reader.interrupt();
                        } else {
                            ensureConnected(appCtx);
                        }
                    }
                } finally {
                    VERIFYING_LIVENESS.set(false);
                    releaseReconnectWakeLock();
                }
            }
        });
    }

    public static void stop() {
        synchronized (LIFECYCLE_LOCK) {
            SHOULD_RUN.set(false);
            CONNECTED.set(false);
            cancelHeartbeat();
            closeActiveSocketQuietly();
            Thread reader = sReaderThread;
            if (reader != null) {
                reader.interrupt();
                sReaderThread = null;
            }
            if (sHeartbeatExec != null) {
                try {
                    sHeartbeatExec.shutdownNow();
                } catch (Throwable ignored) {
                }
                sHeartbeatExec = null;
            }
            releaseReconnectWakeLock();
        }
    }

    private static void runReconnectLoop(final Context appCtx) {
        long backoffMs = 2_000L;
        while (SHOULD_RUN.get()) {
            if (TibyanNotificationHelper.readUserContext(appCtx) == null) {
                SHOULD_RUN.set(false);
                break;
            }
            long sessionStart = System.currentTimeMillis();
            // Hold a brief scoped wakelock during TLS handshake & immediate post-FIN retry so the AP CPU
            // does not re-suspend mid-handshake on cellular CGNAT drops. Released once phx_join completes.
            acquireReconnectWakeLock(appCtx, 10_000L);
            try {
                connectAndRead(appCtx);
            } catch (Throwable ignored) {
            } finally {
                CONNECTED.set(false);
                cancelHeartbeat();
                closeActiveSocketQuietly();
            }

            if (!SHOULD_RUN.get()) {
                releaseReconnectWakeLock();
                break;
            }

            // Reset backoff if the previous socket survived cleanly for >= 20 seconds
            if (System.currentTimeMillis() - sessionStart >= 20_000L) {
                backoffMs = 2_000L;
            } else {
                backoffMs = Math.min(backoffMs * 2L, 30_000L);
            }

            if (backoffMs > 2_000L) {
                releaseReconnectWakeLock();
            } else {
                acquireReconnectWakeLock(appCtx, 3_500L);
            }

            try {
                Thread.sleep(backoffMs);
            } catch (InterruptedException ie) {
                // Woken early by NetworkCallback / screen-on / foreground trigger: retry fast
                backoffMs = 2_000L;
            }
        }
        releaseReconnectWakeLock();
    }

    private static void connectAndRead(final Context appCtx) throws Exception {
        SSLSocket socket = openVerifiedTlsSocket(appCtx);
        sActiveSocket = socket;
        socket.setSoTimeout(SOCKET_READ_TIMEOUT_MS);
        socket.setKeepAlive(true);
        socket.setTcpNoDelay(true);

        InputStream in = socket.getInputStream();
        OutputStream out = socket.getOutputStream();
        sActiveOutputStream = out;

        performWebSocketHandshake(in, out);

        // Join zero-PII broadcast wakeup channel
        String joinFrame = "{\"topic\":\"" + REALTIME_TOPIC
                + "\",\"event\":\"phx_join\",\"payload\":{\"config\":{\"broadcast\":{\"self\":false,\"ack\":false}}},\"ref\":\"1\"}";
        sendTextFrame(out, joinFrame);
        LAST_INBOUND_ELAPSED_MS.set(SystemClock.elapsedRealtime());
        startHeartbeat(out);

        ByteArrayOutputStream fragmentBuffer = new ByteArrayOutputStream();
        int fragmentedOpcode = -1;

        while (SHOULD_RUN.get() && !socket.isClosed()) {
            int b0 = in.read();
            if (b0 == -1) break;
            int b1 = in.read();
            if (b1 == -1) break;

            boolean fin = (b0 & 0x80) != 0;
            int opcode = b0 & 0x0F;
            boolean masked = (b1 & 0x80) != 0;
            long payloadLen = b1 & 0x7F;

            if (payloadLen == 126) {
                int h = in.read();
                int l = in.read();
                if (h == -1 || l == -1) break;
                payloadLen = ((h & 0xFF) << 8) | (l & 0xFF);
            } else if (payloadLen == 127) {
                payloadLen = 0L;
                for (int i = 0; i < 8; i++) {
                    int b = in.read();
                    if (b == -1) throw new EOFException();
                    payloadLen = (payloadLen << 8) | (b & 0xFFL);
                }
            }

            if (payloadLen < 0 || payloadLen > MAX_FRAME_BYTES) {
                break;
            }

            byte[] maskKey = null;
            if (masked) {
                maskKey = new byte[4];
                readFully(in, maskKey, 0, 4);
            }

            byte[] payload = new byte[(int) payloadLen];
            if (payloadLen > 0) {
                readFully(in, payload, 0, (int) payloadLen);
                if (masked && maskKey != null) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] = (byte) (payload[i] ^ maskKey[i & 3]);
                    }
                }
            }

            if (opcode == 0x08) {
                // Close frame
                break;
            } else if (opcode == 0x09) {
                // Ping -> reply with Pong immediately
                LAST_INBOUND_ELAPSED_MS.set(SystemClock.elapsedRealtime());
                sendControlFrame(out, 0x0A, payload);
            } else if (opcode == 0x0A) {
                // Pong frame
                LAST_INBOUND_ELAPSED_MS.set(SystemClock.elapsedRealtime());
                continue;
            } else if (opcode == 0x01 || opcode == 0x00) {
                LAST_INBOUND_ELAPSED_MS.set(SystemClock.elapsedRealtime());
                if (opcode == 0x01) {
                    fragmentBuffer.reset();
                    fragmentedOpcode = 0x01;
                }
                if (fragmentedOpcode == 0x01) {
                    fragmentBuffer.write(payload);
                    if (fin) {
                        String text = new String(fragmentBuffer.toByteArray(), StandardCharsets.UTF_8);
                        fragmentBuffer.reset();
                        fragmentedOpcode = -1;
                        handleRealtimeMessage(appCtx, text);
                    }
                }
            }
        }
    }

    private static SSLSocket openVerifiedTlsSocket(Context appCtx) throws IOException {
        SSLSocketFactory sslFactory = (SSLSocketFactory) SSLSocketFactory.getDefault();
        Network candidateNet = sPreferredNetwork != null
                ? sPreferredNetwork
                : TibyanPushService.getActiveNetwork(appCtx);

        SSLSocket ssl = null;
        sBoundSocketNetwork = null;
        if (candidateNet != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                Socket raw = candidateNet.getSocketFactory().createSocket();
                raw.connect(new InetSocketAddress(SUPABASE_HOST, SUPABASE_PORT), CONNECT_TIMEOUT_MS);
                ssl = (SSLSocket) sslFactory.createSocket(raw, SUPABASE_HOST, SUPABASE_PORT, true);
                sBoundSocketNetwork = candidateNet;
            } catch (Throwable ignored) {
                ssl = null;
                sBoundSocketNetwork = null;
            }
        }

        if (ssl == null) {
            Socket raw = new Socket();
            raw.connect(new InetSocketAddress(SUPABASE_HOST, SUPABASE_PORT), CONNECT_TIMEOUT_MS);
            ssl = (SSLSocket) sslFactory.createSocket(raw, SUPABASE_HOST, SUPABASE_PORT, true);
        }

        ssl.setSoTimeout(CONNECT_TIMEOUT_MS);
        ssl.startHandshake();

        HostnameVerifier verifier = HttpsURLConnection.getDefaultHostnameVerifier();
        if (!verifier.verify(SUPABASE_HOST, ssl.getSession())) {
            try {
                ssl.close();
            } catch (Throwable ignored) {
            }
            throw new SSLHandshakeException("TLS hostname verification failed for " + SUPABASE_HOST);
        }
        return ssl;
    }

    private static void performWebSocketHandshake(InputStream in, OutputStream out) throws IOException {
        byte[] nonce = new byte[16];
        SECURE_RANDOM.nextBytes(nonce);
        String wsKey = Base64.encodeToString(nonce, Base64.NO_WRAP);

        String path = "/realtime/v1/websocket?apikey=" + TibyanNotificationPoller.DEFAULT_ANON_KEY + "&vsn=1.0.0";
        StringBuilder req = new StringBuilder();
        req.append("GET ").append(path).append(" HTTP/1.1\r\n");
        req.append("Host: ").append(SUPABASE_HOST).append("\r\n");
        req.append("Upgrade: websocket\r\n");
        req.append("Connection: Upgrade\r\n");
        req.append("Sec-WebSocket-Key: ").append(wsKey).append("\r\n");
        req.append("Sec-WebSocket-Version: 13\r\n");
        req.append("User-Agent: TibyanAndroidAPK/1.12\r\n\r\n");

        synchronized (WRITE_LOCK) {
            out.write(req.toString().getBytes(StandardCharsets.UTF_8));
            out.flush();
        }

        String statusLine = readAsciiLine(in);
        if (statusLine == null || !statusLine.contains(" 101 ")) {
            throw new IOException("WebSocket upgrade rejected: " + statusLine);
        }
        // Drain response headers until blank line
        while (true) {
            String line = readAsciiLine(in);
            if (line == null || line.isEmpty()) {
                break;
            }
        }
    }

    private static String readAsciiLine(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(128);
        int prev = -1;
        int cur;
        while ((cur = in.read()) != -1) {
            if (cur == '\n') {
                byte[] bytes = baos.toByteArray();
                int len = bytes.length;
                if (len > 0 && prev == '\r') {
                    len--;
                }
                return new String(bytes, 0, len, StandardCharsets.US_ASCII);
            }
            baos.write(cur);
            prev = cur;
            if (baos.size() > 8192) {
                throw new IOException("HTTP header line too long");
            }
        }
        return baos.size() > 0 ? new String(baos.toByteArray(), StandardCharsets.US_ASCII) : null;
    }

    private static void readFully(InputStream in, byte[] buf, int offset, int length) throws IOException {
        int read = 0;
        while (read < length) {
            int n = in.read(buf, offset + read, length - read);
            if (n < 0) {
                throw new EOFException("Unexpected EOF reading WebSocket frame");
            }
            read += n;
        }
    }

    private static void sendTextFrame(OutputStream out, String text) throws IOException {
        sendMaskedFrame(out, 0x01, text.getBytes(StandardCharsets.UTF_8));
    }

    private static void sendControlFrame(OutputStream out, int opcode, byte[] payload) throws IOException {
        byte[] safePayload = payload != null ? payload : new byte[0];
        if (safePayload.length > 125) {
            byte[] truncated = new byte[125];
            System.arraycopy(safePayload, 0, truncated, 0, 125);
            safePayload = truncated;
        }
        sendMaskedFrame(out, opcode, safePayload);
    }

    private static void sendMaskedFrame(OutputStream out, int opcode, byte[] payload) throws IOException {
        byte[] mask = new byte[4];
        SECURE_RANDOM.nextBytes(mask);

        ByteArrayOutputStream frame = new ByteArrayOutputStream(payload.length + 14);
        frame.write(0x80 | (opcode & 0x0F));
        if (payload.length < 126) {
            frame.write(0x80 | payload.length);
        } else if (payload.length <= 65535) {
            frame.write(0x80 | 126);
            frame.write((payload.length >>> 8) & 0xFF);
            frame.write(payload.length & 0xFF);
        } else {
            frame.write(0x80 | 127);
            long len = payload.length;
            for (int i = 7; i >= 0; i--) {
                frame.write((int) ((len >>> (i * 8)) & 0xFF));
            }
        }
        frame.write(mask);
        for (int i = 0; i < payload.length; i++) {
            frame.write(payload[i] ^ mask[i & 3]);
        }

        synchronized (WRITE_LOCK) {
            out.write(frame.toByteArray());
            out.flush();
        }
    }

    private static void startHeartbeat(final OutputStream out) {
        synchronized (LIFECYCLE_LOCK) {
            cancelHeartbeat();
            if (sHeartbeatExec == null || sHeartbeatExec.isShutdown()) {
                sHeartbeatExec = Executors.newSingleThreadScheduledExecutor(new ThreadFactory() {
                    @Override
                    public Thread newThread(Runnable r) {
                        Thread t = new Thread(r, "tibyan-ws-hb");
                        t.setDaemon(true);
                        return t;
                    }
                });
            }
            sHeartbeatFuture = sHeartbeatExec.scheduleWithFixedDelay(new Runnable() {
                @Override
                public void run() {
                    if (!SHOULD_RUN.get()) return;
                    try {
                        int ref = REF_COUNTER.incrementAndGet();
                        String hb = "{\"topic\":\"phoenix\",\"event\":\"heartbeat\",\"payload\":{},\"ref\":\"" + ref + "\"}";
                        sendTextFrame(out, hb);
                    } catch (Throwable ignored) {
                        closeActiveSocketQuietly();
                    }
                }
            }, HEARTBEAT_INTERVAL_SEC, HEARTBEAT_INTERVAL_SEC, TimeUnit.SECONDS);
        }
    }

    private static void cancelHeartbeat() {
        ScheduledFuture<?> future = sHeartbeatFuture;
        if (future != null) {
            try {
                future.cancel(true);
            } catch (Throwable ignored) {
            }
            sHeartbeatFuture = null;
        }
    }

    private static void closeActiveSocketQuietly() {
        sActiveOutputStream = null;
        sBoundSocketNetwork = null;
        SSLSocket sock = sActiveSocket;
        sActiveSocket = null;
        if (sock != null) {
            try {
                sock.close();
            } catch (Throwable ignored) {
            }
        }
    }

    private static void handleRealtimeMessage(final Context appCtx, String rawText) {
        if (rawText == null || rawText.isEmpty()) return;
        try {
            JSONObject msg = new JSONObject(rawText);
            String event = msg.optString("event", "");
            if ("phx_reply".equals(event) && "1".equals(msg.optString("ref", ""))) {
                JSONObject payload = msg.optJSONObject("payload");
                if (payload != null && "ok".equals(payload.optString("status", ""))) {
                    CONNECTED.set(true);
                    LAST_INBOUND_ELAPSED_MS.set(SystemClock.elapsedRealtime());
                    releaseReconnectWakeLock();
                    // Immediate catch-up poll right after (re)connecting so nothing sent offline is missed
                    dispatchInstantWakePoll(appCtx);
                }
                return;
            }
            if ("broadcast".equals(event)) {
                LAST_WAKEUP_AT_MS.set(System.currentTimeMillis());
                dispatchInstantWakePoll(appCtx);
            }
        } catch (Throwable ignored) {
        }
    }

    private static void dispatchInstantWakePoll(final Context appCtx) {
        if (appCtx == null) return;
        long now = System.currentTimeMillis();
        long prev = LAST_WAKE_POLL_DISPATCHED_MS.get();
        long elapsed = now - prev;

        if (elapsed >= WAKE_POLL_COOLDOWN_MS) {
            if (LAST_WAKE_POLL_DISPATCHED_MS.compareAndSet(prev, now)) {
                executeWakePoll(appCtx, true);
                return;
            }
        }

        // Coalesce burst wake broadcasts within WAKE_POLL_COOLDOWN_MS into at most 1 trailing poll
        // to defend battery and Supabase Egress/Log Ingestion against public channel broadcast floods.
        if (TRAILING_WAKE_PENDING.compareAndSet(false, true)) {
            long delayMs = Math.max(500L, WAKE_POLL_COOLDOWN_MS - Math.max(0L, elapsed));
            ScheduledExecutorService exec = sHeartbeatExec;
            if (exec != null && !exec.isShutdown()) {
                try {
                    exec.schedule(new Runnable() {
                        @Override
                        public void run() {
                            TRAILING_WAKE_PENDING.set(false);
                            if (!SHOULD_RUN.get()) return;
                            LAST_WAKE_POLL_DISPATCHED_MS.set(System.currentTimeMillis());
                            executeWakePoll(appCtx, false);
                        }
                    }, delayMs, TimeUnit.MILLISECONDS);
                    return;
                } catch (Throwable ignored) {
                    TRAILING_WAKE_PENDING.set(false);
                }
            } else {
                TRAILING_WAKE_PENDING.set(false);
            }
        }
    }

    private static void executeWakePoll(final Context appCtx, final boolean bypassMinInterval) {
        TibyanPushService.runInBackground(new Runnable() {
            @Override
            public void run() {
                TibyanPushService.acquirePollWakeLock(appCtx, 15_000L);
                try {
                    if (bypassMinInterval) {
                        TibyanNotificationPoller.pollOnce(appCtx, sPreferredNetwork, true);
                    } else {
                        TibyanNotificationPoller.pollOnce(appCtx, sPreferredNetwork, false);
                    }
                    TibyanPrayerScheduler.checkDuePrayersAndNotify(appCtx);
                } finally {
                    TibyanPushService.releasePollWakeLock();
                }
            }
        });
    }
}
