package com.quickverse.bible;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;

/**
 * Botão flutuante do QuickVerse por cima dos outros apps (o mais parecido com o Ctrl+Alt+A
 * do desktop): copiar a referência no Word, no navegador ou num PDF e tocar no botão —
 * o QuickVerse vem para a frente já com o versículo.
 *
 * É opcional (Ajustes) e precisa da permissão "Sobrepor a outras apps". Corre como serviço
 * em primeiro plano; a notificação dele também faz a consulta e tem "Esconder o botão".
 * O botão arrasta-se para qualquer lado e esconde-se enquanto o QuickVerse está aberto.
 */
public class FloatingLookupService extends Service {
    private static final String TAG = "QVLookup";
    private static final String PREFS = "qv_lookup";
    private static final String CHANNEL = "consulta";
    private static final String ACTION_HIDE = "com.quickverse.bible.HIDE_BUBBLE";
    private static final int NOTIFICATION_ID = 69001;
    private static final int SIZE_DP = 50;
    // Opacidade em repouso e durante o toque
    private static final float REST_ALPHA = 0.65f;
    private static final float TOUCH_ALPHA = 0.95f;

    private static FloatingLookupService instance = null;
    private static boolean appVisible = false;

    private WindowManager windows;
    private View bubble;
    private WindowManager.LayoutParams params;

    // ---------- ligar / desligar ----------

    static boolean enabled(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("bubble", false);
    }

    static boolean permitted(Context context) {
        return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(context);
    }

    static void setEnabled(Context context, boolean value) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("bubble", value).apply();
        sync(context);
    }

    /** Põe o serviço de acordo com a opção e a permissão (ao abrir o app, ao ligar o aparelho, ao mudar a opção) */
    static void sync(Context context) {
        Intent intent = new Intent(context, FloatingLookupService.class);
        try {
            if (enabled(context) && permitted(context)) {
                if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
                else context.startService(intent);
            } else {
                context.stopService(intent);
            }
        } catch (Exception error) {
            Log.w(TAG, "bubble sync", error);
        }
    }

    /** O botão não aparece por cima do próprio QuickVerse */
    static void setAppVisible(boolean visible) {
        appVisible = visible;
        if (instance != null && instance.bubble != null) instance.bubble.setVisibility(visible ? View.GONE : View.VISIBLE);
    }

    // ---------- serviço ----------

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        windows = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_HIDE.equals(intent.getAction())) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("bubble", false).apply();
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            Notification notification = buildNotification();
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION_ID, notification);
        } catch (Exception error) {
            Log.w(TAG, "bubble foreground", error);
        }
        if (!permitted(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        showBubble();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (bubble != null) {
            try { windows.removeView(bubble); } catch (Exception ignored) { }
            bubble = null;
        }
        if (instance == this) instance = null;
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Ao rodar o ecrã o botão volta a encostar-se a uma margem
        if (bubble != null) bubble.post(() -> snap(false));
    }

    private Intent lookupIntent() {
        return new Intent(this, MainActivity.class)
            .setAction(LookupPlugin.ACTION_CLIPBOARD)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    private Notification buildNotification() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.lookup_bubble_channel), NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        int immutable = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent open = PendingIntent.getActivity(this, 1, lookupIntent(), immutable | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent hide = PendingIntent.getService(this, 2,
            new Intent(this, FloatingLookupService.class).setAction(ACTION_HIDE), immutable | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        return builder
            .setSmallIcon(R.drawable.ic_stat_quickverse)
            .setColor(0xFF2B5A9E)
            .setContentTitle(getString(R.string.lookup_bubble_title))
            .setContentText(getString(R.string.lookup_bubble_text))
            .setContentIntent(open)
            .setOngoing(true)
            .setShowWhen(false)
            .addAction(new Notification.Action.Builder(null, getString(R.string.lookup_bubble_hide), hide).build())
            .build();
    }

    // ---------- o botão ----------

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private Point screen() {
        Point size = new Point();
        if (Build.VERSION.SDK_INT >= 30) {
            // O ecrã inteiro, não a janela do app (que pode estar em janela flutuante ou dividida)
            android.graphics.Rect bounds = windows.getMaximumWindowMetrics().getBounds();
            size.set(bounds.width(), bounds.height());
        } else {
            windows.getDefaultDisplay().getRealSize(size);
        }
        return size;
    }

    private void showBubble() {
        if (bubble != null) return;
        int size = dp(SIZE_DP);
        FrameLayout view = new FrameLayout(this);
        // Discreto: cinza neutro translúcido, sem sombra; fica mais visível só enquanto é tocado
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(0xB3383C42);
        circle.setStroke(dp(1f), 0x33FFFFFF);
        view.setBackground(circle);
        view.setElevation(0);
        view.setAlpha(REST_ALPHA);
        view.setContentDescription(getString(R.string.lookup_tile));
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_stat_quickverse);
        icon.setColorFilter(0xE6FFFFFF);
        int pad = dp(13);
        icon.setPadding(pad, pad, pad, pad);
        view.addView(icon, new FrameLayout.LayoutParams(size, size));

        params = new WindowManager.LayoutParams(
            size, size,
            Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START;
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        Point screen = screen();
        // Posição guardada: lado (0 esquerda, 1 direita) e altura em fração do ecrã
        params.x = prefs.getInt("bubbleSide", 1) == 1 ? screen.x - size - dp(6) : dp(6);
        params.y = Math.round(prefs.getFloat("bubbleY", 0.38f) * screen.y);

        view.setOnTouchListener(new DragListener());
        view.setVisibility(appVisible ? View.GONE : View.VISIBLE);
        try {
            windows.addView(view, params);
            bubble = view;
        } catch (Exception error) {
            Log.w(TAG, "bubble add", error);
            stopSelf();
        }
    }

    /** Encosta o botão à margem mais próxima e guarda a posição */
    private void snap(boolean save) {
        if (bubble == null) return;
        Point screen = screen();
        int size = dp(SIZE_DP);
        boolean right = params.x + size / 2 > screen.x / 2;
        params.x = right ? screen.x - size - dp(6) : dp(6);
        params.y = Math.max(dp(32), Math.min(params.y, screen.y - size - dp(56)));
        try { windows.updateViewLayout(bubble, params); } catch (Exception ignored) { }
        if (save) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putInt("bubbleSide", right ? 1 : 0)
                .putFloat("bubbleY", (float) params.y / Math.max(1, screen.y))
                .apply();
        }
    }

    private void lookup() {
        Log.d(TAG, "bubble tap");
        try {
            startActivity(lookupIntent());
        } catch (Exception error) {
            Log.w(TAG, "bubble open", error);
        }
    }

    private class DragListener implements View.OnTouchListener {
        private final int slop = ViewConfiguration.get(FloatingLookupService.this).getScaledTouchSlop();
        private float downX, downY;
        private int startX, startY;
        private boolean dragging;

        @Override
        public boolean onTouch(View view, MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = event.getRawX();
                    downY = event.getRawY();
                    startX = params.x;
                    startY = params.y;
                    dragging = false;
                    view.setAlpha(TOUCH_ALPHA);
                    return true;
                case MotionEvent.ACTION_MOVE: {
                    float dx = event.getRawX() - downX;
                    float dy = event.getRawY() - downY;
                    if (!dragging && Math.hypot(dx, dy) > slop) dragging = true;
                    if (dragging) {
                        params.x = startX + Math.round(dx);
                        params.y = startY + Math.round(dy);
                        try { windows.updateViewLayout(bubble, params); } catch (Exception ignored) { }
                    }
                    return true;
                }
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    view.setAlpha(REST_ALPHA);
                    if (dragging) snap(true);
                    else if (event.getActionMasked() == MotionEvent.ACTION_UP) lookup();
                    return true;
                default:
                    return false;
            }
        }
    }
}
