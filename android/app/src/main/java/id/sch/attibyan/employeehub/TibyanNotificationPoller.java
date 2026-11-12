package id.sch.attibyan.employeehub;

import android.content.Context;
import android.net.Network;
import android.os.Build;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Non-blocking polling cycle shared by TibyanPushService, TibyanKeepAliveJobService,
 * and TibyanBootReceiver inside :tibyan_push.
 * Enhanced with socket watchdog, process network-binding bypass, and live sync indicator.
 */
public final class TibyanNotificationPoller {
    public static final String KEY_USER_CONTEXT = "user_context_json";
    public static final String DEFAULT_SUPABASE_URL = "https://bijibaewmhlbnzgnyuoe.supabase.co";
    public static final String DEFAULT_ANON_KEY =
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpamliYWV3bWhsYm56Z255dW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI3NDE4ODksImV4cCI6MjEwODMxNzg4OX0.0OK4gOQO77LzYPqbi59F7BP-psUE8NjgHLba88n0pF8";

    private static final long INITIAL_SEED_GRACE_MS = 25L * 1000L;
    private static final long LOCK_TIMEOUT_MS = 8000L;
    private static final AtomicLong LAST_POLL_START_MS = new AtomicLong(0L);
    private static final AtomicReference<HttpURLConnection> ACTIVE_HTTP_CONN = new AtomicReference<>(null);

    private TibyanNotificationPoller() {}

    public static void pollOnce(Context context) {
        if (context == null) return;
        long now = System.currentTimeMillis();
        long prev = LAST_POLL_START_MS.get();
        if (now - prev < 1500L) {
            return;
        }
        if (now - prev < LOCK_TIMEOUT_MS && !LAST_POLL_START_MS.compareAndSet(prev, now)) {
            return;
        }
        LAST_POLL_START_MS.set(now);

        // Abort any previous hanging HTTP socket before starting a fresh one
        HttpURLConnection stale = ACTIVE_HTTP_CONN.getAndSet(null);
        if (stale != null) {
            try {
                stale.disconnect();
            } catch (Throwable ignored) {
            }
        }

        try {
            String contextRaw = TibyanNotificationHelper.readUserContext(context);
            if (contextRaw == null || contextRaw.isEmpty()) return;

            JSONObject ctx = new JSONObject(contextRaw);
            String supabaseUrl = ctx.optString("supabaseUrl", DEFAULT_SUPABASE_URL);
            if (supabaseUrl.isEmpty()) supabaseUrl = DEFAULT_SUPABASE_URL;
            String anonKey = ctx.optString("supabaseAnonKey", DEFAULT_ANON_KEY);
            if (anonKey.isEmpty()) anonKey = DEFAULT_ANON_KEY;

            boolean initialSeedDone = TibyanNotificationHelper.isInitialSeedDone(context);
            String primaryUserId = ctx.optString("userId", "").trim();
            if (primaryUserId.isEmpty()) {
                primaryUserId = ctx.optString("profileId", "").trim();
            }

            JSONArray tokens = ctx.optJSONArray("devicePollTokens");
            boolean anyServerPollSucceeded = false;

            // 1. Server-resolved notifications via push-poll (includes both public.notifications & shared_notifications_v1)
            if (tokens != null && tokens.length() > 0) {
                for (int i = 0; i < tokens.length(); i++) {
                    String token = tokens.optString(i, "").trim();
                    if (token.isEmpty()) continue;
                    JSONObject bodyObj = new JSONObject()
                            .put("device_token", token)
                            .put("diag_info", "coloros_v1.5_apk");
                    if (!primaryUserId.isEmpty()) {
                        bodyObj.put("profile_id", primaryUserId);
                    }
                    String resp = httpPost(supabaseUrl + "/functions/v1/push-poll", anonKey, bodyObj.toString());
                    if (resp == null) continue;
                    anyServerPollSucceeded = true;
                    JSONObject respJson = new JSONObject(resp);
                    long serverNowMs = parseIso(respJson.optString("server_time", ""));
                    JSONArray list = respJson.optJSONArray("notifications");
                    if (list != null) {
                        showServerResolved(context, list, initialSeedDone, serverNowMs);
                    }
                }
            }

            if (!anyServerPollSucceeded && !primaryUserId.isEmpty()) {
                JSONObject bodyObj = new JSONObject()
                        .put("profile_id", primaryUserId)
                        .put("diag_info", "coloros_v1.5_apk_fallback");
                String resp = httpPost(supabaseUrl + "/functions/v1/push-poll", anonKey, bodyObj.toString());
                if (resp != null) {
                    anyServerPollSucceeded = true;
                    JSONObject respJson = new JSONObject(resp);
                    long serverNowMs = parseIso(respJson.optString("server_time", ""));
                    JSONArray list = respJson.optJSONArray("notifications");
                    if (list != null) {
                        showServerResolved(context, list, initialSeedDone, serverNowMs);
                    }
                }
            }

            // 2. Only download the 74 KB shared_notifications_v1 fallback if push-poll was unreachable
            if (!anyServerPollSucceeded) {
                Set<String> aliases = toLowerSet(ctx.optJSONArray("employeeAliases"));
                if (!primaryUserId.isEmpty()) aliases.add(primaryUserId.toLowerCase());
                Set<String> roles = toLowerSet(ctx.optJSONArray("roleCodes"));
                String institutionId = ctx.optString("institutionId", "");
                String configJson = httpGet(
                        supabaseUrl + "/rest/v1/app_master_configs?key=eq.shared_notifications_v1&select=value",
                        anonKey
                );
                if (configJson != null && configJson.startsWith("[")) {
                    anyServerPollSucceeded = true;
                    JSONArray rows = new JSONArray(configJson);
                    JSONObject first = rows.length() > 0 ? rows.optJSONObject(0) : null;
                    JSONArray shared = first != null ? first.optJSONArray("value") : null;
                    if (shared != null) {
                        showSharedConfig(context, shared, aliases, roles, institutionId, initialSeedDone);
                    }
                }
            }

            if (anyServerPollSucceeded) {
                TibyanNotificationHelper.purgeServiceNotification(context);
            }

            if (!initialSeedDone) {
                TibyanNotificationHelper.markInitialSeedDone(context);
            }
        } catch (Throwable ignored) {
            // transient network / parse errors: try again next cycle
        } finally {
            LAST_POLL_START_MS.set(0L);
        }
    }

    private static void showServerResolved(
            Context context,
            JSONArray list,
            boolean initialSeedDone,
            long serverNowMs
    ) {
        for (int i = 0; i < list.length(); i++) {
            JSONObject n = list.optJSONObject(i);
            if (n == null) continue;
            String id = n.optString("id", "");
            if (id.isEmpty() || TibyanNotificationHelper.isNotificationSeen(context, id)) continue;

            if (!initialSeedDone) {
                long createdAt = parseIso(n.optString("created_at", ""));
                long refNow = serverNowMs > 0 ? serverNowMs : System.currentTimeMillis();
                if (createdAt > 0 && (refNow - createdAt) > INITIAL_SEED_GRACE_MS) {
                    TibyanNotificationHelper.markNotificationSeen(context, id);
                    continue;
                }
            }

            TibyanNotificationHelper.showHeadsUpNotification(
                    context,
                    id,
                    n.optString("title", "Tibyan Employee Hub"),
                    n.optString("body", "Anda memiliki notifikasi baru"),
                    n.optString("action_url", "/")
            );
        }
    }

    private static void showSharedConfig(
            Context context,
            JSONArray notifs,
            Set<String> aliases,
            Set<String> roles,
            String institutionId,
            boolean initialSeedDone
    ) {
        int limit = Math.min(notifs.length(), 25);
        for (int i = 0; i < limit; i++) {
            JSONObject n = notifs.optJSONObject(i);
            if (n == null) continue;
            String id = n.optString("id", "");
            if (id.isEmpty() || id.startsWith("a1000000-")) continue;
            if (!n.isNull("read_at")) {
                String r = n.optString("read_at", "");
                if (!r.isEmpty() && !r.equals("null")) continue;
            }
            if (TibyanNotificationHelper.isNotificationSeen(context, id)) continue;

            if (!initialSeedDone) {
                TibyanNotificationHelper.markNotificationSeen(context, id);
                continue;
            }

            if (matches(n, aliases, roles, institutionId)) {
                TibyanNotificationHelper.showHeadsUpNotification(
                        context,
                        id,
                        n.optString("title", "Tibyan Employee Hub"),
                        n.optString("body", "Anda memiliki notifikasi baru"),
                        n.optString("action_url", "/")
                );
            }
        }
    }

    private static boolean matches(JSONObject n, Set<String> aliases, Set<String> roles, String userInstitutionId) {
        String recipientId = n.optString("recipient_id", "").trim().toLowerCase();
        String employeeId = n.optString("employee_id", "").trim().toLowerCase();
        String targetId = n.optString("target_id", "").trim().toLowerCase();
        String targetRole = n.optString("target_role", "").trim().toLowerCase();
        String targetScope = n.optString("target_scope", "").trim().toLowerCase();
        String notifInst = n.optString("institution_id", "").trim();

        if (!recipientId.isEmpty() && aliases.contains(recipientId)) return true;
        if (!employeeId.isEmpty() && aliases.contains(employeeId)) return true;
        if (!targetId.isEmpty() && aliases.contains(targetId)) return true;

        boolean instOk = notifInst.isEmpty() || notifInst.equals("null") || userInstitutionId.isEmpty()
                || notifInst.equalsIgnoreCase(userInstitutionId);

        String role = targetRole;
        if (role.isEmpty() && recipientId.startsWith("role:")) role = recipientId.substring(5).trim();
        if (!role.isEmpty() && roles.contains(role) && instOk) return true;

        boolean broadcast = recipientId.equals("broadcast-target") || recipientId.equals("all")
                || targetScope.equals("broadcast") || targetScope.equals("yayasan")
                || targetScope.equals("institution");
        return broadcast && instOk;
    }

    private static Set<String> toLowerSet(JSONArray arr) {
        Set<String> out = new HashSet<>();
        if (arr == null) return out;
        for (int i = 0; i < arr.length(); i++) {
            String v = arr.optString(i, "").trim().toLowerCase();
            if (!v.isEmpty()) out.add(v);
        }
        return out;
    }

    private static long parseIso(String iso) {
        if (iso == null || iso.length() < 19) return 0L;
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date d = sdf.parse(iso.substring(0, 19));
            return d != null ? d.getTime() : 0L;
        } catch (Exception e) {
            return 0L;
        }
    }

    private static String httpGet(String urlStr, String anonKey) {
        return request("GET", urlStr, anonKey, null);
    }

    private static String httpPost(String urlStr, String anonKey, String body) {
        return request("POST", urlStr, anonKey, body);
    }

    private static String request(String method, String urlStr, String anonKey, String body) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            Network net = TibyanPushService.getActiveNetwork();
            if (net != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                conn = (HttpURLConnection) net.openConnection(url);
            } else {
                conn = (HttpURLConnection) url.openConnection();
            }

            ACTIVE_HTTP_CONN.set(conn);

            conn.setRequestMethod(method);
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setUseCaches(false);
            conn.setRequestProperty("Connection", "close");
            conn.setRequestProperty("Cache-Control", "no-cache");
            conn.setRequestProperty("apikey", anonKey);
            conn.setRequestProperty("Authorization", "Bearer " + anonKey);
            conn.setRequestProperty("Accept", "application/json");
            if (body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                }
            }
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                return sb.toString();
            }
        } catch (Throwable e) {
            return null;
        } finally {
            ACTIVE_HTTP_CONN.compareAndSet(conn, null);
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Throwable ignored) {
                }
            }
        }
    }
}
