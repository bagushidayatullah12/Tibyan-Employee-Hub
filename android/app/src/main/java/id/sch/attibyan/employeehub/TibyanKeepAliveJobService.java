package id.sch.attibyan.employeehub;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/**
 * OS-level self-chaining JobScheduler watchdog managed by system_server.
 * - JOB_ID_FAST (7702): One-shot job with 6s minimumLatency / 10s overrideDeadline that
 *   chains itself at the end of every run, polling Supabase every ~6-10s even when the
 *   application is swiped away from Recent Apps.
 * - JOB_ID_PERSISTED (7703): Persisted 15-min periodic job across device reboots.
 */
public class TibyanKeepAliveJobService extends JobService {
    private static final int JOB_ID_FAST = 7702;
    private static final int JOB_ID_PERSISTED = 7703;

    public static void schedule(Context context) {
        scheduleFast(context, 5000L);
        schedulePersisted(context);
    }

    public static void scheduleFast(Context context, long delayMs) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            JobInfo fastInfo = new JobInfo.Builder(JOB_ID_FAST, cn)
                    .setMinimumLatency(Math.max(2000L, delayMs))
                    .setOverrideDeadline(Math.max(6000L, delayMs + 4000L))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build();
            js.schedule(fastInfo);
        } catch (Exception ignored) {
        }
    }

    private static void schedulePersisted(Context context) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            for (JobInfo j : js.getAllPendingJobs()) {
                if (j.getId() == JOB_ID_PERSISTED) return;
            }
            ComponentName cn = new ComponentName(context, TibyanKeepAliveJobService.class);
            JobInfo persistedInfo = new JobInfo.Builder(JOB_ID_PERSISTED, cn)
                    .setPeriodic(15 * 60 * 1000L)
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build();
            js.schedule(persistedInfo);
        } catch (Exception ignored) {
        }
    }

    public static void cancel(Context context) {
        try {
            JobScheduler js = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js != null) {
                js.cancel(JOB_ID_FAST);
                js.cancel(JOB_ID_PERSISTED);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context appCtx = getApplicationContext();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    TibyanNotificationHelper.purgeServiceNotification(appCtx);
                    if (TibyanNotificationHelper.readUserContext(appCtx) != null) {
                        TibyanPushService.ensureDaemonRunning(appCtx);
                        long sessionEnd = System.currentTimeMillis() + 40000L;
                        while (System.currentTimeMillis() < sessionEnd) {
                            TibyanNotificationPoller.pollOnce(appCtx);
                            try {
                                Thread.sleep(4000L);
                            } catch (InterruptedException ie) {
                                break;
                            }
                        }
                        TibyanPushService.scheduleRestartAlarm(appCtx, 4000L);
                        scheduleFast(appCtx, 3000L);
                    }
                } finally {
                    jobFinished(params, false);
                }
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        final Context appCtx = getApplicationContext();
        if (TibyanNotificationHelper.readUserContext(appCtx) != null) {
            scheduleFast(appCtx, 2000L);
            TibyanPushService.scheduleRestartAlarm(appCtx, 3000L);
        }
        return true;
    }
}
