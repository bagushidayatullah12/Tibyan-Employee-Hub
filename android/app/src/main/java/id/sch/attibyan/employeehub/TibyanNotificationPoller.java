package id.sch.attibyan.employeehub;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Network;
import android.os.Build;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Non-blocking polling cycle shared by TibyanPushService, TibyanKeepAliveJobService,
 * and TibyanBootReceiver.
 * Implements resilient multi-source polling with Android 14-16 per-job Network binding & fallback:
 *   Tier 1: Edge Function (/functions/v1/push-poll) with non-expiring bound device_token
 *   Tier 2: Direct PostgreSQL RPC (/rest/v1/rpc/poll_native_push_notifications) with device_token
 *   Tier 3: Authenticated user session fallback (only when Tier 1 & Tier 2 do not succeed,
 *           preventing WebView single-use refresh_token races) + device_token self-healing
 */
public final class TibyanNotificationPoller {
    public static final String KEY_USER_CONTEXT = "user_context_json";
    public static final String DEFAULT_SUPABASE_URL = "https://gclbfgszstthdsbtwsjg.supabase.co";
    public static final String DEFAULT_ANON_KEY =
            "sb_publishable_YGvZptMDFbk1tcnIuSLmiA_ZhQah2s0";

    private static final long INITIAL_SEED_GRACE_MS = 25L * 1000L;
    private static final long SHARED_NOTIF_WINDOW_MS = 24L * 60L * 60L * 1000L;
    private static final long MIN_POLL_INTERVAL_MS = 1500L;
    private static final long STUCK_POLL_TIMEOUT_MS = 25_000L;
    private static final Pattern EMP_PREFIX_PATTERN = Pattern.compile("^emp[-_]?(\\d+)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern SYNTH_UUID_PATTERN = Pattern.compile(
            "^bbbbbbbb-(\\d{4})-0000-0000-[0-9a-f]{12}$", Pattern.CASE_INSENSITIVE);
    private static final Pattern ISO_OFFSET_PATTERN = Pattern.compile("([+-])(\\d{2}):?(\\d{2})$");

    private static final AtomicBoolean IS_POLLING = new AtomicBoolean(false);
    private static final AtomicBoolean ACTIVE_POLL_HAS_NETWORK = new AtomicBoolean(false);
    private static final AtomicLong LAST_POLL_START_MS = new AtomicLong(0L);
    private static final AtomicReference<HttpURLConnection> ACTIVE_HTTP_CONN = new AtomicReference<>(null);

    // Non-sensitive live telemetry for in-app PushDiagnosticsPanel verification
    private static volatile long sLastPollAtMs = 0L;
    private static volatile boolean sLastPollOk = false;
    private static volatile String sLastPollTier = "none";
    private static volatile int sLastPollStatusCode = 0;
    private static volatile String sLastPollError = "";
    private static volatile boolean sTelemetryLoaded = false;

    private static final class HttpResult {
        final int statusCode;
        final String body;
        final String errorReason;

        HttpResult(int statusCode, String body, String errorReason) {
            this.statusCode = statusCode;
            this.body = body;
            this.errorReason = errorReason != null ? errorReason : "";
        }
    }

    private TibyanNotificationPoller() {}

    private static void hydratePersistedTelemetryIfNeeded(Context context) {
        if (sTelemetryLoaded || context == null) return;
        sTelemetryLoaded = true;
        if (sLastPollAtMs > 0L) return;
        try {
            SharedPreferences prefs = context.getApplicationContext()
                    .getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
            sLastPollAtMs = prefs.getLong("diag_last_poll_at_ms", 0L);
            sLastPollOk = prefs.getBoolean("diag_last_poll_ok", false);
            sLastPollTier = prefs.getString("diag_last_poll_tier", "none");
            sLastPollStatusCode = prefs.getInt("diag_last_poll_status", 0);
            sLastPollError = prefs.getString("diag_last_poll_error", "");
        } catch (Throwable ignored) {
        }
    }

    public static String getDiagnosticsJson(Context context) {
        try {
            hydratePersistedTelemetryIfNeeded(context);
            String rawCtx = context != null ? TibyanNotificationHelper.readUserContext(context) : null;
            boolean hasUserContext = rawCtx != null && !rawCtx.isEmpty();
            boolean hasDevicePollToken = false;
            int devicePollTokenCount = 0;
            boolean hasUserAccessToken = false;
            if (hasUserContext) {
                try {
                    JSONObject ctx = new JSONObject(rawCtx);
                    JSONArray tokens = ctx.optJSONArray("devicePollTokens");
                    if (tokens != null) {
                        for (int i = 0; i < tokens.length(); i++) {
                            if (!tokens.optString(i, "").trim().isEmpty()) {
                                devicePollTokenCount++;
                            }
                        }
                    }
                    hasDevicePollToken = devicePollTokenCount > 0;
                    hasUserAccessToken = !ctx.optString("userAccessToken", "").trim().isEmpty();
                } catch (Throwable ignored) {
                }
            }
            JSONObject out = new JSONObject();
            out.put("foregroundServiceRunning", TibyanPushService.isForegroundRunning());
            out.put("fgsType", TibyanPushService.getActiveFgsType());
            out.put("realtimeSocketConnected", TibyanRealtimeWakeClient.isConnected());
            out.put("lastWakeupAtMs", TibyanRealtimeWakeClient.getLastWakeupAtMs());
            out.put("isIgnoringBattery", context != null && TibyanBatteryHelper.isIgnoring(context));
            out.put("notificationsEnabled", context != null && TibyanNotificationHelper.areNotificationsEnabled(context));
            out.put("canUseFullScreenIntent", context == null || TibyanNotificationHelper.canUseFullScreenIntent(context));
            out.put("directBootReady", context != null && TibyanNotificationHelper.hasDeviceProtectedSessionFlag(context));
            out.put("lastBootRecoveryAtMs", context != null ? TibyanNotificationHelper.getLastBootRecoveryAtMs(context) : 0L);
            out.put("firstSyncedAtMs", context != null ? TibyanNotificationHelper.getFirstContextSyncedAtMs(context) : 0L);
            out.put("hasUserContext", hasUserContext);
            out.put("hasDevicePollToken", hasDevicePollToken);
            out.put("devicePollTokenCount", devicePollTokenCount);
            out.put("hasUserAccessToken", hasUserAccessToken);
            out.put("lastPollAtMs", sLastPollAtMs);
            out.put("lastPollOk", sLastPollOk);
            out.put("lastPollTier", sLastPollTier);
            out.put("lastPollStatusCode", sLastPollStatusCode);
            out.put("lastPollError", sLastPollError);
            return out.toString();
        } catch (Throwable ignored) {
            return "{}";
        }
    }

    public static boolean hasSucceededSince(long wallTimeMs) {
        return sLastPollOk && sLastPollAtMs >= wallTimeMs;
    }

    public static void pollOnce(Context context) {
        pollOnce(context, null, false, false);
    }

    public static boolean pollOnce(Context context, Network preferredNetwork) {
        return pollOnce(context, preferredNetwork, preferredNetwork != null, false);
    }

    public static boolean pollOnce(Context context, Network preferredNetwork, boolean bypassMinInterval) {
        return pollOnce(context, preferredNetwork, bypassMinInterval, false);
    }

    public static boolean pollOnce(
            Context context,
            Network preferredNetwork,
            boolean bypassMinInterval,
            boolean silentSeedOnly
    ) {
        if (context == null) return false;
        long now = System.currentTimeMillis();
        long prevStart = LAST_POLL_START_MS.get();
        boolean hasPreferredNetwork = preferredNetwork != null;

        if (IS_POLLING.get()) {
            // Prioritize OS-granted eBPF JobScheduler Network handle over an in-flight unbound poll.
            if (hasPreferredNetwork && !ACTIVE_POLL_HAS_NETWORK.get()) {
                HttpURLConnection unboundConn = ACTIVE_HTTP_CONN.getAndSet(null);
                if (unboundConn != null) {
                    try {
                        unboundConn.disconnect();
                    } catch (Throwable ignored) {
                    }
                }
                for (int i = 0; i < 20 && IS_POLLING.get(); i++) {
                    try {
                        Thread.sleep(100L);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            }
            now = System.currentTimeMillis();
            prevStart = LAST_POLL_START_MS.get();
            if (IS_POLLING.get()) {
                if (now - prevStart < STUCK_POLL_TIMEOUT_MS) {
                    return false;
                }
                HttpURLConnection stale = ACTIVE_HTTP_CONN.getAndSet(null);
                if (stale != null) {
                    try {
                        stale.disconnect();
                    } catch (Throwable ignored) {
                    }
                }
                IS_POLLING.set(false);
            }
        }

        // Only throttle rapid back-to-back calls when the previous poll actually succeeded.
        if (!bypassMinInterval && sLastPollOk && (now - prevStart < MIN_POLL_INTERVAL_MS)) {
            return false;
        }

        if (!IS_POLLING.compareAndSet(false, true)) {
            return false;
        }
        ACTIVE_POLL_HAS_NETWORK.set(hasPreferredNetwork);
        LAST_POLL_START_MS.set(now);

        boolean anyServerPollSucceeded = false;
        try {
            TibyanNotificationHelper.reloadSeenIdsFromDisk(context);
            String contextRaw = TibyanNotificationHelper.readUserContext(context);
            if (contextRaw == null || contextRaw.isEmpty()) return false;

            JSONObject ctx = new JSONObject(contextRaw);
            // Pin Supabase endpoint strictly to official origin to prevent token exfiltration
            String supabaseUrl = DEFAULT_SUPABASE_URL;
            String anonKey = DEFAULT_ANON_KEY;

            boolean initialSeedDone = TibyanNotificationHelper.isInitialSeedDone(context);
            long firstSyncedAtMs = TibyanNotificationHelper.getFirstContextSyncedAtMs(context);
            if (firstSyncedAtMs <= 0L) {
                firstSyncedAtMs = ctx.optLong("syncedAt", 0L);
            }
            JSONArray tokens = ctx.optJSONArray("devicePollTokens");
            Set<String> aliases = buildContextAliases(ctx);
            Set<String> roles = toLowerSet(ctx.optJSONArray("roleCodes"));
            String institutionId = ctx.optString("institutionId", "");
            String userAccessToken = ctx.optString("userAccessToken", "").trim();
            String userRefreshToken = ctx.optString("userRefreshToken", "").trim();
            boolean[] deviceTokenRejected = new boolean[]{false};

            boolean hasAnyDeviceToken = tokens != null && tokens.length() > 0;
            if (!hasAnyDeviceToken && userAccessToken.isEmpty() && userRefreshToken.isEmpty()) {
                recordPollOutcome(context, false, "no_credentials", 0, "missing_device_and_session_token");
                return false;
            }

            // Tier 1 (Ultra-Low Quota Primary): Direct PostgreSQL RPC using bound device_token.
            // Executes all checks in 1 single SQL call (0 Edge Function Invocations & ~10x less Log Ingestion than Edge fan-out).
            anyServerPollSucceeded = pollViaNativeRpcWithDeviceToken(
                    context, preferredNetwork, supabaseUrl, anonKey, tokens, aliases, roles, institutionId, initialSeedDone, firstSyncedAtMs, deviceTokenRejected, silentSeedOnly);
            if (anyServerPollSucceeded) {
                recordPollOutcome(context, true, "rpc_device_token", 200, "");
            }

            // Tier 2 (Fallback): Edge Function (/functions/v1/push-poll) with non-expiring device_token
            if (!anyServerPollSucceeded) {
                anyServerPollSucceeded = pollViaEdgePushPoll(
                        context, preferredNetwork, supabaseUrl, anonKey, tokens, aliases, roles, institutionId, initialSeedDone, firstSyncedAtMs, deviceTokenRejected, silentSeedOnly);
                if (anyServerPollSucceeded) {
                    recordPollOutcome(context, true, "edge_push_poll", 200, "");
                }
            }

            // Tier 3: Authenticated JWT fallback — runs ONLY when Tier 1 & Tier 2 did not succeed
            // (e.g., first login before device_token is registered, revoked device_token, or Edge outage).
            // Skipping Tier 3 whenever Tier 1/2 succeeds eliminates 4 redundant REST calls per tick AND
            // prevents background grant_type=refresh_token from colliding with WebView's rotating refresh token!
            if (!anyServerPollSucceeded && (!userAccessToken.isEmpty() || !userRefreshToken.isEmpty())) {
                boolean authPollSucceeded = pollViaAuthenticatedFallback(
                        context,
                        preferredNetwork,
                        supabaseUrl,
                        anonKey,
                        ctx,
                        tokens,
                        userAccessToken,
                        userRefreshToken,
                        aliases,
                        roles,
                        institutionId,
                        initialSeedDone,
                        firstSyncedAtMs,
                        deviceTokenRejected[0],
                        silentSeedOnly);
                if (authPollSucceeded) {
                    anyServerPollSucceeded = true;
                    recordPollOutcome(context, true, "authenticated_fallback", 200, "");
                } else {
                    recordPollOutcome(context, false, "authenticated_fallback", sLastPollStatusCode,
                            sLastPollError.isEmpty() ? "auth_fallback_failed" : sLastPollError);
                }
            }

            if (anyServerPollSucceeded) {
                if (!initialSeedDone) {
                    TibyanNotificationHelper.markInitialSeedDone(context);
                }
            } else {
                sLastPollAtMs = System.currentTimeMillis();
                sLastPollOk = false;
            }
        } catch (Throwable e) {
            recordPollOutcome(context, false, "error", 0, e.getClass().getSimpleName());
        } finally {
            ACTIVE_POLL_HAS_NETWORK.set(false);
            IS_POLLING.set(false);
        }
        return anyServerPollSucceeded;
    }

    private static void recordPollOutcome(boolean ok, String tier, int statusCode, String error) {
        recordPollOutcome(null, ok, tier, statusCode, error);
    }

    private static void recordPollOutcome(Context context, boolean ok, String tier, int statusCode, String error) {
        long now = System.currentTimeMillis();
        sLastPollAtMs = now;
        sLastPollOk = ok;
        sLastPollTier = tier != null ? tier : "none";
        sLastPollStatusCode = statusCode;
        sLastPollError = error != null ? error : "";
        sTelemetryLoaded = true;
        if (context != null) {
            try {
                SharedPreferences prefs = context.getApplicationContext()
                        .getSharedPreferences(TibyanNotificationHelper.PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                        .putLong("diag_last_poll_at_ms", now)
                        .putBoolean("diag_last_poll_ok", ok)
                        .putString("diag_last_poll_tier", sLastPollTier)
                        .putInt("diag_last_poll_status", statusCode)
                        .putString("diag_last_poll_error", sLastPollError)
                        .apply();
            } catch (Throwable ignored) {
            }
        }
    }

    private static int extractEmployeeSequenceNumber(String raw) {
        if (raw == null) return -1;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return -1;
        try {
            Matcher empMatcher = EMP_PREFIX_PATTERN.matcher(trimmed);
            if (empMatcher.matches()) {
                return Integer.parseInt(empMatcher.group(1));
            }
            Matcher uuidMatcher = SYNTH_UUID_PATTERN.matcher(trimmed);
            if (uuidMatcher.matches()) {
                return Integer.parseInt(uuidMatcher.group(1));
            }
        } catch (NumberFormatException ignored) {
        }
        return -1;
    }

    private static void addExpandedEmployeeAliases(Set<String> set, String raw) {
        if (raw == null) return;
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if (clean.isEmpty()) return;
        set.add(clean);
        int seq = extractEmployeeSequenceNumber(clean);
        if (seq > 0 && seq <= 9999) {
            set.add(String.format(Locale.US, "emp-%03d", seq));
            set.add("emp-" + seq);
            set.add(String.format(Locale.US, "bbbbbbbb-%04d-0000-0000-%012x", seq, seq));
            set.add(String.format(Locale.US, "bbbbbbbb-%04d-0000-0000-%012d", seq, seq));
        }
    }

    private static Set<String> buildContextAliases(JSONObject ctx) {
        Set<String> aliases = new HashSet<>();
        JSONArray rawArr = ctx.optJSONArray("employeeAliases");
        if (rawArr != null) {
            for (int i = 0; i < rawArr.length(); i++) {
                addExpandedEmployeeAliases(aliases, rawArr.optString(i, ""));
            }
        }
        addExpandedEmployeeAliases(aliases, ctx.optString("profileId", ""));
        addExpandedEmployeeAliases(aliases, ctx.optString("userId", ""));
        addExpandedEmployeeAliases(aliases, ctx.optString("employeeId", ""));
        addExpandedEmployeeAliases(aliases, ctx.optString("employeeCode", ""));
        return aliases;
    }

    private static boolean pollViaEdgePushPoll(
            Context context,
            Network preferredNetwork,
            String supabaseUrl,
            String anonKey,
            JSONArray tokens,
            Set<String> aliases,
            Set<String> roles,
            String institutionId,
            boolean initialSeedDone,
            long firstSyncedAtMs,
            boolean[] deviceTokenRejected,
            boolean silentSeedOnly
    ) {
        if (tokens == null || tokens.length() == 0) return false;
        boolean succeeded = false;
        for (int i = 0; i < tokens.length(); i++) {
            String token = tokens.optString(i, "").trim();
            if (token.isEmpty()) continue;
            try {
                JSONObject bodyObj = new JSONObject()
                        .put("device_token", token)
                        .put("diag_info", "tibyan_apk_v1.12");
                HttpResult res = requestWithStatus(
                        context,
                        preferredNetwork,
                        "POST",
                        supabaseUrl + "/functions/v1/push-poll",
                        anonKey,
                        anonKey,
                        bodyObj.toString());
                if (res.statusCode == 401) {
                    deviceTokenRejected[0] = true;
                    recordPollOutcome(context, false, "edge_push_poll", 401, "device_token_rejected");
                    continue;
                }
                if (res.statusCode < 200 || res.statusCode >= 300 || res.body == null) {
                    recordPollOutcome(context, false, "edge_push_poll", res.statusCode, res.errorReason);
                    continue;
                }
                JSONObject respJson = new JSONObject(res.body);
                if (!respJson.optBoolean("ok", false)) {
                    String err = respJson.optString("error", "");
                    if ("invalid_device_token".equals(err) || "device_revoked".equals(err)) {
                        deviceTokenRejected[0] = true;
                    }
                    continue;
                }
                succeeded = true;
                long serverNowMs = parseIso(respJson.optString("server_time", ""));
                JSONArray list = respJson.optJSONArray("notifications");
                if (list != null) {
                    showServerResolved(context, list, aliases, roles, institutionId, initialSeedDone, firstSyncedAtMs, serverNowMs, silentSeedOnly);
                }
            } catch (Throwable ignored) {
            }
        }
        return succeeded;
    }

    private static boolean pollViaNativeRpcWithDeviceToken(
            Context context,
            Network preferredNetwork,
            String supabaseUrl,
            String anonKey,
            JSONArray tokens,
            Set<String> aliases,
            Set<String> roles,
            String institutionId,
            boolean initialSeedDone,
            long firstSyncedAtMs,
            boolean[] deviceTokenRejected,
            boolean silentSeedOnly
    ) {
        if (tokens == null || tokens.length() == 0) return false;
        boolean succeeded = false;
        for (int i = 0; i < tokens.length(); i++) {
            String token = tokens.optString(i, "").trim();
            if (token.isEmpty()) continue;
            try {
                JSONObject bodyObj = new JSONObject().put("p_device_token", token);
                HttpResult res = requestWithStatus(
                        context,
                        preferredNetwork,
                        "POST",
                        supabaseUrl + "/rest/v1/rpc/poll_native_push_notifications",
                        anonKey,
                        anonKey,
                        bodyObj.toString());
                if (res.statusCode == 401) {
                    deviceTokenRejected[0] = true;
                    continue;
                }
                if (res.statusCode < 200 || res.statusCode >= 300 || res.body == null) {
                    recordPollOutcome(context, false, "rpc_device_token", res.statusCode, res.errorReason);
                    continue;
                }
                JSONObject respJson = new JSONObject(res.body);
                if (!respJson.optBoolean("ok", false)) {
                    String err = respJson.optString("error", "");
                    if ("invalid_device_token".equals(err) || "unauthorized".equals(err)) {
                        deviceTokenRejected[0] = true;
                    }
                    continue;
                }
                succeeded = true;
                long serverNowMs = parseIso(respJson.optString("server_time", ""));
                JSONArray list = respJson.optJSONArray("notifications");
                if (list != null) {
                    showServerResolved(context, list, aliases, roles, institutionId, initialSeedDone, firstSyncedAtMs, serverNowMs, silentSeedOnly);
                }
            } catch (Throwable ignored) {
            }
        }
        return succeeded;
    }

    private static boolean pollViaAuthenticatedFallback(
            Context context,
            Network preferredNetwork,
            String supabaseUrl,
            String anonKey,
            JSONObject ctx,
            JSONArray tokens,
            String accessToken,
            String refreshToken,
            Set<String> aliases,
            Set<String> roles,
            String institutionId,
            boolean initialSeedDone,
            long firstSyncedAtMs,
            boolean forceReRegisterDeviceToken,
            boolean silentSeedOnly
    ) {
        String activeToken = accessToken != null ? accessToken : "";
        boolean refreshedThisRun = false;
        boolean anyOk = false;
        try {
            if (activeToken.isEmpty() && refreshToken != null && !refreshToken.isEmpty()) {
                String[] refreshed = refreshUserSessionTokens(context, preferredNetwork, supabaseUrl, anonKey, refreshToken);
                refreshedThisRun = true;
                if (refreshed != null) {
                    activeToken = refreshed[0];
                    ctx.put("userAccessToken", refreshed[0]);
                    if (!refreshed[1].isEmpty()) {
                        ctx.put("userRefreshToken", refreshed[1]);
                    }
                    TibyanNotificationHelper.writeUserContext(context, ctx.toString());
                }
            }
            if (activeToken.isEmpty()) {
                return false;
            }

            // 3A. Authenticated PostgreSQL RPC (respects server-side notification_read_receipts)
            JSONObject rpcBody = new JSONObject().put("p_device_token", JSONObject.NULL);
            HttpResult rpcRes = requestWithStatus(
                    context,
                    preferredNetwork,
                    "POST",
                    supabaseUrl + "/rest/v1/rpc/poll_native_push_notifications",
                    anonKey,
                    activeToken,
                    rpcBody.toString());

            if (rpcRes.statusCode == 401 && !refreshedThisRun && refreshToken != null && !refreshToken.isEmpty()) {
                String[] refreshed = refreshUserSessionTokens(context, preferredNetwork, supabaseUrl, anonKey, refreshToken);
                refreshedThisRun = true;
                if (refreshed != null) {
                    activeToken = refreshed[0];
                    ctx.put("userAccessToken", refreshed[0]);
                    if (!refreshed[1].isEmpty()) {
                        ctx.put("userRefreshToken", refreshed[1]);
                    }
                    TibyanNotificationHelper.writeUserContext(context, ctx.toString());
                    rpcRes = requestWithStatus(
                            context,
                            preferredNetwork,
                            "POST",
                            supabaseUrl + "/rest/v1/rpc/poll_native_push_notifications",
                            anonKey,
                            activeToken,
                            rpcBody.toString());
                }
            }

            if (rpcRes.statusCode >= 200 && rpcRes.statusCode < 300 && rpcRes.body != null) {
                JSONObject respJson = new JSONObject(rpcRes.body);
                if (respJson.optBoolean("ok", false)) {
                    selfHealDevicePollTokenIfMissing(
                            context, preferredNetwork, supabaseUrl, anonKey, activeToken, ctx, tokens, forceReRegisterDeviceToken);
                    long serverNowMs = parseIso(respJson.optString("server_time", ""));
                    JSONArray list = respJson.optJSONArray("notifications");
                    if (list != null) {
                        showServerResolved(context, list, aliases, roles, institutionId, initialSeedDone, firstSyncedAtMs, serverNowMs, silentSeedOnly);
                    }
                    // Tier 3A RPC already merges public.notifications, shared_notifications_v1, and read receipts
                    // in one single SQL call; return immediately to avoid 3 redundant PostgREST Egress queries!
                    return true;
                }
            }

            // 3B. Direct REST notifications table query
            HttpResult restRes = requestWithStatus(
                    context,
                    preferredNetwork,
                    "GET",
                    supabaseUrl + "/rest/v1/notifications?select=id,recipient_id,employee_id,target_id,target_role,target_scope,institution_id,event_type,deduplication_key,title,body,action_url,priority,created_at,read_at&read_at=is.null&order=created_at.desc&limit=40",
                    anonKey,
                    activeToken,
                    null);
            if (restRes.statusCode == 401 && !refreshedThisRun && refreshToken != null && !refreshToken.isEmpty()) {
                String[] refreshed = refreshUserSessionTokens(context, preferredNetwork, supabaseUrl, anonKey, refreshToken);
                refreshedThisRun = true;
                if (refreshed != null) {
                    activeToken = refreshed[0];
                    ctx.put("userAccessToken", refreshed[0]);
                    if (!refreshed[1].isEmpty()) {
                        ctx.put("userRefreshToken", refreshed[1]);
                    }
                    TibyanNotificationHelper.writeUserContext(context, ctx.toString());
                    restRes = requestWithStatus(
                            context,
                            preferredNetwork,
                            "GET",
                            supabaseUrl + "/rest/v1/notifications?select=id,recipient_id,employee_id,target_id,target_role,target_scope,institution_id,event_type,deduplication_key,title,body,action_url,priority,created_at,read_at&read_at=is.null&order=created_at.desc&limit=40",
                            anonKey,
                            activeToken,
                            null);
                }
            }

            Set<String> remoteReadIds = null;
            if (restRes.statusCode >= 200 && restRes.statusCode < 300 && restRes.body != null) {
                selfHealDevicePollTokenIfMissing(
                        context, preferredNetwork, supabaseUrl, anonKey, activeToken, ctx, tokens, forceReRegisterDeviceToken);
                JSONArray rows = new JSONArray(restRes.body);
                if (rows.length() > 0) {
                    remoteReadIds = fetchRemoteReadReceiptIds(context, preferredNetwork, supabaseUrl, anonKey, activeToken);
                }
                showMatchedRows(
                        context,
                        rows,
                        aliases,
                        roles,
                        institutionId,
                        initialSeedDone,
                        firstSyncedAtMs,
                        System.currentTimeMillis(),
                        false,
                        remoteReadIds,
                        silentSeedOnly);
                anyOk = true;
            }

            // 3C. Fallback query to shared_notifications_v1
            HttpResult sharedRes = requestWithStatus(
                    context,
                    preferredNetwork,
                    "GET",
                    supabaseUrl + "/rest/v1/app_master_configs?select=value&key=eq.shared_notifications_v1",
                    anonKey,
                    activeToken,
                    null);
            if (sharedRes.statusCode >= 200 && sharedRes.statusCode < 300 && sharedRes.body != null) {
                JSONArray wrapper = new JSONArray(sharedRes.body);
                if (wrapper.length() > 0) {
                    JSONObject rowObj = wrapper.optJSONObject(0);
                    JSONArray sharedRows = rowObj != null ? rowObj.optJSONArray("value") : null;
                    if (sharedRows != null && sharedRows.length() > 0) {
                        if (remoteReadIds == null) {
                            remoteReadIds = fetchRemoteReadReceiptIds(context, preferredNetwork, supabaseUrl, anonKey, activeToken);
                        }
                        showMatchedRows(
                                context,
                                sharedRows,
                                aliases,
                                roles,
                                institutionId,
                                initialSeedDone,
                                firstSyncedAtMs,
                                System.currentTimeMillis(),
                                true,
                                remoteReadIds,
                                silentSeedOnly);
                    }
                }
                anyOk = true;
            }
            if (!anyOk) {
                int errCode = restRes.statusCode != 0 ? restRes.statusCode : rpcRes.statusCode;
                String errReason = !restRes.errorReason.isEmpty() ? restRes.errorReason : rpcRes.errorReason;
                sLastPollStatusCode = errCode;
                sLastPollError = errReason.isEmpty() && errCode > 0 ? ("http_" + errCode) : errReason;
            }
        } catch (Throwable ignored) {
        }
        return anyOk;
    }

    private static Set<String> fetchRemoteReadReceiptIds(
            Context context,
            Network preferredNetwork,
            String supabaseUrl,
            String anonKey,
            String activeToken
    ) {
        Set<String> ids = new HashSet<>();
        try {
            HttpResult res = requestWithStatus(
                    context,
                    preferredNetwork,
                    "GET",
                    supabaseUrl + "/rest/v1/notification_read_receipts?select=notification_id&order=read_at.desc&limit=200",
                    anonKey,
                    activeToken,
                    null);
            if (res.statusCode >= 200 && res.statusCode < 300 && res.body != null) {
                JSONArray arr = new JSONArray(res.body);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject item = arr.optJSONObject(i);
                    if (item == null) continue;
                    String nid = item.optString("notification_id", "").trim();
                    if (!nid.isEmpty()) {
                        ids.add(nid);
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return ids;
    }

    private static String[] refreshUserSessionTokens(
            Context context,
            Network preferredNetwork,
            String supabaseUrl,
            String anonKey,
            String refreshToken
    ) {
        try {
            JSONObject body = new JSONObject().put("refresh_token", refreshToken);
            HttpResult res = requestWithStatus(
                    context,
                    preferredNetwork,
                    "POST",
                    supabaseUrl + "/auth/v1/token?grant_type=refresh_token",
                    anonKey,
                    anonKey,
                    body.toString());
            if (res.statusCode >= 200 && res.statusCode < 300 && res.body != null) {
                JSONObject parsed = new JSONObject(res.body);
                String newAccess = parsed.optString("access_token", "").trim();
                String newRefresh = parsed.optString("refresh_token", "").trim();
                if (!newAccess.isEmpty()) {
                    return new String[]{newAccess, newRefresh};
                }
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    private static void selfHealDevicePollTokenIfMissing(
            Context context,
            Network preferredNetwork,
            String supabaseUrl,
            String anonKey,
            String accessToken,
            JSONObject ctx,
            JSONArray existingTokens,
            boolean forceReRegister
    ) {
        if (!forceReRegister && existingTokens != null && existingTokens.length() > 0) return;
        String activeProfileId = ctx.optString("profileId", "").trim();
        try {
            HttpResult regRes = null;
            if (!activeProfileId.isEmpty()) {
                JSONObject regBody = new JSONObject()
                        .put("p_device_label", "android-apk")
                        .put("p_profile_id", activeProfileId);
                regRes = requestWithStatus(
                        context,
                        preferredNetwork,
                        "POST",
                        supabaseUrl + "/rest/v1/rpc/register_native_push_device",
                        anonKey,
                        accessToken,
                        regBody.toString());
            }
            if (regRes == null || regRes.statusCode < 200 || regRes.statusCode >= 300) {
                JSONObject fallbackBody = new JSONObject().put("p_device_label", "android-apk");
                regRes = requestWithStatus(
                        context,
                        preferredNetwork,
                        "POST",
                        supabaseUrl + "/rest/v1/rpc/register_native_push_device",
                        anonKey,
                        accessToken,
                        fallbackBody.toString());
            }
            if (regRes.statusCode >= 200 && regRes.statusCode < 300 && regRes.body != null) {
                String token = regRes.body.trim().replace("\"", "");
                if (token.matches("^[0-9a-fA-F]{64}$")) {
                    JSONArray arr = new JSONArray();
                    arr.put(token);
                    ctx.put("devicePollTokens", arr);
                    TibyanNotificationHelper.writeUserContext(context, ctx.toString());
                }
            }
        } catch (Throwable ignored) {
        }
    }

    private static void showServerResolved(
            Context context,
            JSONArray list,
            Set<String> aliases,
            Set<String> roles,
            String institutionId,
            boolean initialSeedDone,
            long firstSyncedAtMs,
            long serverNowMs,
            boolean silentSeedOnly
    ) {
        boolean isAppResumed = TibyanPushService.isActivityResumed();
        long referenceNowMs = serverNowMs > 0L ? serverNowMs : System.currentTimeMillis();
        for (int i = 0; i < list.length(); i++) {
            JSONObject n = list.optJSONObject(i);
            if (n == null) continue;
            String id = n.optString("id", "");
            if (id.isEmpty() || TibyanNotificationHelper.isNotificationSeen(context, id)) continue;

            boolean hasTargetMetadata =
                    n.has("recipient_id") || n.has("employee_id") || n.has("target_id")
                    || n.has("target_role") || n.has("target_scope");
            if (hasTargetMetadata && aliases != null && !aliases.isEmpty()
                    && !matches(n, aliases, roles, institutionId)) {
                continue;
            }

            long createdAt = parseIso(n.optString("created_at", ""));
            if (!initialSeedDone) {
                boolean createdBeforeSessionStart =
                        firstSyncedAtMs <= 0L || createdAt < (firstSyncedAtMs - 10_000L);
                if (createdAt > 0 && (referenceNowMs - createdAt) > INITIAL_SEED_GRACE_MS && createdBeforeSessionStart) {
                    TibyanNotificationHelper.markNotificationSeen(context, id);
                    continue;
                }
            }

            long notificationAgeMs = (createdAt > 0L && referenceNowMs >= createdAt)
                    ? (referenceNowMs - createdAt)
                    : 0L;
            // Zero-clock-skew suppression: only suppress stale (> 90s) unread backlog when user is
            // actively viewing the open app; NEVER suppress in Recent Apps / screen off / closed app
            // (!isAppResumed) and NEVER suppress fresh (< 90s) real-time notifications.
            boolean suppressForOpenApp = silentSeedOnly
                    || (isAppResumed && (createdAt <= 0L || notificationAgeMs > 90_000L));
            if (suppressForOpenApp) {
                TibyanNotificationHelper.markNotificationSeen(context, id);
                continue;
            }

            TibyanNotificationHelper.showHeadsUpNotification(
                    context,
                    id,
                    n.optString("title", "Tibyan Employee Hub"),
                    n.optString("body", "Anda memiliki notifikasi baru"),
                    n.optString("action_url", "/"),
                    n.optString("event_type", ""),
                    n.optString("deduplication_key", ""),
                    n.optString("sound_variant", "")
            );
        }
    }

    private static void showMatchedRows(
            Context context,
            JSONArray notifs,
            Set<String> aliases,
            Set<String> roles,
            String institutionId,
            boolean initialSeedDone,
            long firstSyncedAtMs,
            long serverNowMs,
            boolean enforceRecentWindow,
            Set<String> remoteReadIds,
            boolean silentSeedOnly
    ) {
        int limit = Math.min(notifs.length(), 60);
        long refNow = serverNowMs > 0 ? serverNowMs : System.currentTimeMillis();
        boolean isAppResumed = TibyanPushService.isActivityResumed();
        for (int i = 0; i < limit; i++) {
            JSONObject n = notifs.optJSONObject(i);
            if (n == null) continue;
            String id = n.optString("id", "");
            if (id.isEmpty() || id.startsWith("a1000000-")) continue;
            if (remoteReadIds != null && remoteReadIds.contains(id)) {
                TibyanNotificationHelper.markNotificationSeen(context, id);
                continue;
            }
            if (!n.isNull("read_at")) {
                String r = n.optString("read_at", "");
                if (!r.isEmpty() && !r.equals("null")) continue;
            }
            if (TibyanNotificationHelper.isNotificationSeen(context, id)) continue;

            long createdAt = parseIso(n.optString("created_at", ""));
            if (!initialSeedDone) {
                boolean createdBeforeSessionStart =
                        firstSyncedAtMs <= 0L || createdAt < (firstSyncedAtMs - 10_000L);
                if (createdAt > 0 && (refNow - createdAt) > INITIAL_SEED_GRACE_MS && createdBeforeSessionStart) {
                    TibyanNotificationHelper.markNotificationSeen(context, id);
                    continue;
                }
            } else if (enforceRecentWindow && createdAt > 0 && (refNow - createdAt) > SHARED_NOTIF_WINDOW_MS) {
                continue;
            }

            if (matches(n, aliases, roles, institutionId)) {
                long notificationAgeMs = (createdAt > 0L && refNow >= createdAt)
                        ? (refNow - createdAt)
                        : 0L;
                boolean suppressForOpenApp = silentSeedOnly
                        || (isAppResumed && (createdAt <= 0L || notificationAgeMs > 90_000L));
                if (suppressForOpenApp) {
                    TibyanNotificationHelper.markNotificationSeen(context, id);
                    continue;
                }
                TibyanNotificationHelper.showHeadsUpNotification(
                        context,
                        id,
                        n.optString("title", "Tibyan Employee Hub"),
                        n.optString("body", "Anda memiliki notifikasi baru"),
                        n.optString("action_url", "/"),
                        n.optString("event_type", ""),
                        n.optString("deduplication_key", ""),
                        n.optString("sound_variant", "")
                );
            }
        }
    }

    private static boolean matchesSequenceAlias(String candidate, Set<String> aliases) {
        int seq = extractEmployeeSequenceNumber(candidate);
        if (seq <= 0 || seq > 9999) return false;
        String canonicalShort = String.format(Locale.US, "emp-%03d", seq);
        if (aliases.contains(canonicalShort) || aliases.contains("emp-" + seq)) {
            return true;
        }
        String canonicalHex = String.format(Locale.US, "bbbbbbbb-%04d-0000-0000-%012x", seq, seq);
        String canonicalDec = String.format(Locale.US, "bbbbbbbb-%04d-0000-0000-%012d", seq, seq);
        return aliases.contains(canonicalHex) || aliases.contains(canonicalDec);
    }

    private static boolean matches(JSONObject n, Set<String> aliases, Set<String> roles, String userInstitutionId) {
        String recipientId = n.optString("recipient_id", "").trim().toLowerCase(Locale.ROOT);
        String employeeId = n.optString("employee_id", "").trim().toLowerCase(Locale.ROOT);
        String targetId = n.optString("target_id", "").trim().toLowerCase(Locale.ROOT);
        String targetRole = n.optString("target_role", "").trim().toLowerCase(Locale.ROOT);
        String targetScope = n.optString("target_scope", "").trim().toLowerCase(Locale.ROOT);
        String notifInst = n.optString("institution_id", "").trim();

        if (!recipientId.isEmpty() && (aliases.contains(recipientId) || matchesSequenceAlias(recipientId, aliases))) {
            return true;
        }
        if (!employeeId.isEmpty() && (aliases.contains(employeeId) || matchesSequenceAlias(employeeId, aliases))) {
            return true;
        }
        if (!targetId.isEmpty() && (aliases.contains(targetId) || matchesSequenceAlias(targetId, aliases))) {
            return true;
        }

        boolean instOk = notifInst.isEmpty() || notifInst.equals("null") || userInstitutionId.isEmpty()
                || notifInst.equalsIgnoreCase(userInstitutionId);

        String role = targetRole;
        if (role.isEmpty() && recipientId.startsWith("role:")) role = recipientId.substring(5).trim();
        boolean isCrossBranchRole = "super_admin".equals(role)
                || "pembina_yayasan".equals(role)
                || "admin_hr".equals(role);
        if (!role.isEmpty() && roles.contains(role) && (instOk || isCrossBranchRole)) return true;

        boolean isPersonalTarget = targetScope.equals("user") || targetScope.equals("personal");
        boolean broadcast = !isPersonalTarget
                && (recipientId.equals("broadcast-target") || recipientId.equals("all")
                || targetScope.equals("broadcast") || targetScope.equals("yayasan")
                || targetScope.equals("institution") || targetScope.equals("all")
                || ((targetScope.equals("division") || targetScope.equals("unit") || targetScope.equals("position"))
                        && (recipientId.isEmpty() || recipientId.equals("broadcast-target") || recipientId.equals("all"))));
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
        if (iso == null) return 0L;
        String trimmed = iso.trim();
        if (trimmed.length() < 19) return 0L;
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date d = sdf.parse(trimmed.substring(0, 19));
            if (d == null) return 0L;
            long utcMs = d.getTime();

            String tail = trimmed.substring(19);
            Matcher offsetMatcher = ISO_OFFSET_PATTERN.matcher(tail);
            if (offsetMatcher.find()) {
                int sign = "-".equals(offsetMatcher.group(1)) ? -1 : 1;
                int hours = Integer.parseInt(offsetMatcher.group(2));
                int mins = Integer.parseInt(offsetMatcher.group(3));
                long offsetMs = sign * ((hours * 60L) + mins) * 60_000L;
                return utcMs - offsetMs;
            }
            return utcMs;
        } catch (Exception e) {
            return 0L;
        }
    }

    /**
     * Executes an HTTPS request with ordered multi-route network fallback:
     *   1. preferredNetwork (e.g. JobParameters.getNetwork() granted by Android 14-16 eBPF)
     *   2. Fresh validated TibyanPushService.getActiveNetwork(context)
     *   3. Default process socket (url.openConnection())
     */
    private static HttpResult requestWithStatus(
            Context context,
            Network preferredNetwork,
            String method,
            String urlStr,
            String anonKey,
            String bearerToken,
            String body
    ) {
        List<Network> routeCandidates = new ArrayList<>(3);
        if (preferredNetwork != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            routeCandidates.add(preferredNetwork);
        }
        Network activeNet = context != null
                ? TibyanPushService.getActiveNetwork(context)
                : TibyanPushService.getActiveNetwork();
        if (activeNet != null
                && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP
                && !activeNet.equals(preferredNetwork)) {
            routeCandidates.add(activeNet);
        }
        // Always include default process route (null) as final fallback if bound Network fails
        routeCandidates.add(null);

        HttpResult lastResult = new HttpResult(0, null, "network_unreachable");
        for (Network candidate : routeCandidates) {
            HttpResult attempt = executeSingleHttpRequest(candidate, method, urlStr, anonKey, bearerToken, body);
            if (attempt.statusCode > 0) {
                return attempt;
            }
            lastResult = attempt;
        }
        return lastResult;
    }

    private static boolean isJwtToken(String token) {
        if (token == null) return false;
        String trimmed = token.trim();
        if (trimmed.isEmpty() || trimmed.startsWith("sb_publishable_") || trimmed.startsWith("sb_secret_")) {
            return false;
        }
        int firstDot = trimmed.indexOf('.');
        if (firstDot <= 0) return false;
        int secondDot = trimmed.indexOf('.', firstDot + 1);
        return secondDot > firstDot + 1 && trimmed.indexOf('.', secondDot + 1) == -1;
    }

    private static HttpResult executeSingleHttpRequest(
            Network boundNetwork,
            String method,
            String urlStr,
            String anonKey,
            String bearerToken,
            String body
    ) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            if (boundNetwork != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                conn = (HttpURLConnection) boundNetwork.openConnection(url);
            } else {
                conn = (HttpURLConnection) url.openConnection();
            }

            ACTIVE_HTTP_CONN.set(conn);

            conn.setRequestMethod(method);
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(6000);
            conn.setUseCaches(false);
            conn.setRequestProperty("Connection", "close");
            conn.setRequestProperty("Cache-Control", "no-cache");
            conn.setRequestProperty("apikey", anonKey);
            String resolvedBearer = (bearerToken != null && !bearerToken.isEmpty())
                    ? bearerToken
                    : (isJwtToken(anonKey) ? anonKey : null);
            if (resolvedBearer != null && !resolvedBearer.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + resolvedBearer);
            }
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
            InputStream stream = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            if (stream == null) {
                return new HttpResult(code, null, "");
            }
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                return new HttpResult(code, sb.toString(), "");
            }
        } catch (Throwable e) {
            return new HttpResult(0, null, e.getClass().getSimpleName());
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
