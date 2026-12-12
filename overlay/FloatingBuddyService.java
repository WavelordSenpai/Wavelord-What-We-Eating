package com.wavelord.whatweeating;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

public class FloatingBuddyService extends Service {
    public static final String ACTION_HIDE = "com.wavelord.whatweeating.ACTION_HIDE_BUDDY";
    private static final String CH = "buddy_channel";
    private static final int NOTIF_ID = 1001;

    private FloatingBuddy buddy;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_HIDE.equals(intent.getAction())) {
            tearDownOverlay();
            return START_NOT_STICKY;
        }

        startForeground(NOTIF_ID, makeNotification());
        showBubble();
        return START_STICKY;
    }

    private void tearDownOverlay() {
        if (buddy != null) {
            buddy.hide();
            buddy = null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }

    private Notification makeNotification() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CH, "Wave Buddy", NotificationManager.IMPORTANCE_LOW);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CH)
                .setContentTitle("Wave Buddy is floating \uD83C\uDF54")
                .setContentText("Tap the bubble for Return to App, Talk to AI, or Exit App")
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    private void showBubble() {
        if (buddy != null) return;
        buddy = new FloatingBuddy(this, this::tearDownOverlay);
        buddy.show();
    }

    @Override
    public void onDestroy() {
        if (buddy != null) {
            buddy.hide();
            buddy = null;
        }
        super.onDestroy();
    }
}
