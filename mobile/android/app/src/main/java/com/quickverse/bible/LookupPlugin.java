package com.quickverse.bible;

import android.app.StatusBarManager;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Consulta de versículos a partir de outros apps (o equivalente ao Ctrl+Alt+A do desktop):
 * - selecionar texto no navegador, num PDF ou documento e escolher "QuickVerse" no menu
 *   (Intent.ACTION_PROCESS_TEXT);
 * - ou "Compartilhar" -> QuickVerse (Intent.ACTION_SEND, text/plain).
 * O texto fica à espera até o JavaScript o pedir (takePending) ou chega pelo evento "text".
 *
 * Também abre documentos para o leitor (PDF, Word, EPUB, ODT, TXT): "Abrir com" (ACTION_VIEW)
 * ou "Compartilhar" com um arquivo (ACTION_SEND + EXTRA_STREAM). O arquivo é copiado para a
 * cache do app e o caminho vai para o JavaScript (takePendingFile ou o evento "file").
 */
@CapacitorPlugin(name = "QVLookup")
public class LookupPlugin extends Plugin {
    /** Bloco dos Ajustes rápidos e atalho do ícone: consultar o que está copiado */
    static final String ACTION_CLIPBOARD = "com.quickverse.bible.LOOKUP_CLIPBOARD";

    private static final String TAG = "QVLookup";
    private static final String PREFS = "qv_lookup";
    private static String pending = null;
    /** O bloco da cortina ou o atalho pediram para consultar o que está copiado */
    private static boolean wantClipboard = false;
    private static String pendingSource = null;
    private static JSObject pendingFile = null;
    private static LookupPlugin instance = null;
    private static final long MAX_FILE_BYTES = 60L * 1024 * 1024;

    @Override
    public void load() {
        instance = this;
    }

    /** Chamado pela MainActivity ao abrir ou ao receber um novo Intent */
    static void handle(Context context, Intent intent) {
        if (intent == null) return;
        String text = null;
        String source = null;
        String action = intent.getAction();
        Uri document = documentUri(intent);
        if (document != null) {
            intent.setAction(Intent.ACTION_MAIN);
            copyDocument(context.getApplicationContext(), document, intent.getType());
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Intent.ACTION_PROCESS_TEXT.equals(action)) {
            CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            text = value != null ? value.toString() : null;
            source = "selection";
        } else if (Intent.ACTION_SEND.equals(action) && "text/plain".equals(intent.getType())) {
            text = intent.getStringExtra(Intent.EXTRA_TEXT);
            source = "share";
        } else if (ACTION_CLIPBOARD.equals(action)) {
            // A área de transferência só se lê quando a janela ganha o foco (onFocus)
            intent.setAction(Intent.ACTION_MAIN);
            wantClipboard = true;
            return;
        }
        if (text == null || text.trim().isEmpty()) return;
        // Não voltar a tratar o mesmo Intent (ex.: ao rodar o ecrã)
        intent.setAction(Intent.ACTION_MAIN);
        deliver(text, source);
    }

    /** O documento de um "Abrir com" ou de um "Compartilhar" com arquivo (texto partilhado não conta) */
    @SuppressWarnings("deprecation")
    private static Uri documentUri(Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action)) return intent.getData();
        if (!Intent.ACTION_SEND.equals(action)) return null;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if ("text/plain".equals(intent.getType()) && text != null && !text.trim().isEmpty()) return null;
        Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return stream instanceof Uri ? (Uri) stream : null;
    }

    /** Copia o documento para a cache (fora da thread principal) e entrega o caminho ao JavaScript */
    private static void copyDocument(Context context, Uri uri, String type) {
        new Thread(() -> {
            String name = displayName(context, uri);
            File dir = new File(context.getCacheDir(), "shared-docs");
            File[] old = dir.listFiles();
            if (old != null) for (File file : old) file.delete();
            dir.mkdirs();
            String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            if (safe.length() > 120) safe = safe.substring(safe.length() - 120);
            File target = new File(dir, System.currentTimeMillis() + "-" + safe);
            JSObject data = new JSObject();
            data.put("name", name);
            data.put("type", type);
            try (InputStream in = context.getContentResolver().openInputStream(uri);
                 OutputStream out = new FileOutputStream(target)) {
                if (in == null) throw new java.io.IOException("no stream");
                byte[] buffer = new byte[64 * 1024];
                long total = 0;
                int read;
                while ((read = in.read(buffer)) > 0) {
                    total += read;
                    if (total > MAX_FILE_BYTES) throw new java.io.IOException("too-big");
                    out.write(buffer, 0, read);
                }
                data.put("path", target.getAbsolutePath());
            } catch (Exception error) {
                Log.w(TAG, "document", error);
                target.delete();
                data.put("error", "too-big".equals(error.getMessage()) ? "too-big" : "invalid");
            }
            pendingFile = data;
            if (instance != null) instance.notifyListeners("file", data, true);
        }).start();
    }

    private static String displayName(Context context, Uri uri) {
        String name = null;
        if ("content".equals(uri.getScheme())) {
            try (Cursor cursor = context.getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
            } catch (Exception error) {
                Log.w(TAG, "name", error);
            }
        }
        if (name == null || name.trim().isEmpty()) name = uri.getLastPathSegment();
        return name == null || name.trim().isEmpty() ? "Documento" : name.trim();
    }

    private static void deliver(String text, String source) {
        if (text.length() > 20000) text = text.substring(0, 20000);
        pending = text;
        pendingSource = source;
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("text", text);
            data.put("source", source);
            instance.notifyListeners("text", data, true);
        }
    }

    /**
     * Chamado pela MainActivity quando a janela ganha o foco (abrir o app, voltar de outro app,
     * fechar a cortina) — o único momento em que o Android deixa ler a área de transferência.
     * Como o Ctrl+Alt+A do desktop: se houver uma cópia nova, o texto vai para o JavaScript,
     * que mostra a consulta se nele houver referências bíblicas.
     */
    static void onFocus(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean asked = wantClipboard;
        wantClipboard = false;
        if (!asked && !prefs.getBoolean("auto", true)) return;
        try {
            ClipboardManager manager = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
            if (manager == null) return;
            ClipDescription description = manager.getPrimaryClipDescription();
            long stamp = description != null && Build.VERSION.SDK_INT >= 26 ? description.getTimestamp() : 0;
            long seen = prefs.getLong("seen", 0);
            boolean isText = description != null && description.hasMimeType("text/*");
            Log.d(TAG, "focus asked=" + asked + " stamp=" + stamp + " seen=" + seen + " text=" + isText);
            if (!asked && (stamp == 0 || stamp <= seen || !isText)) return;
            String text = "";
            if (isText) {
                ClipData clip = manager.getPrimaryClip();
                if (clip != null && clip.getItemCount() > 0) {
                    CharSequence value = clip.getItemAt(0).coerceToText(context);
                    text = value != null ? value.toString().trim() : "";
                }
            }
            prefs.edit().putLong("seen", stamp).apply();
            if (!asked && text.isEmpty()) return;
            deliver(text, asked ? "clipboard" : "copied");
        } catch (Exception error) {
            Log.w(TAG, "clipboard", error);
        }
    }

    /** Ligar/desligar a consulta automática do que foi copiado (Ajustes) */
    @PluginMethod
    public void setAuto(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean("auto", Boolean.TRUE.equals(call.getBoolean("enabled", true))).apply();
        call.resolve();
    }

    @PluginMethod
    public void takePending(PluginCall call) {
        JSObject result = new JSObject();
        result.put("text", pending);
        result.put("source", pendingSource);
        pending = null;
        pendingSource = null;
        call.resolve(result);
    }

    /** O documento aberto a partir de outro app: { path, name, type } ou { error }, ou vazio */
    @PluginMethod
    public void takePendingFile(PluginCall call) {
        JSObject result = pendingFile != null ? pendingFile : new JSObject();
        pendingFile = null;
        call.resolve(result);
    }

    /** Pede ao Android para pôr o bloco "Consultar versículo" na cortina (Android 13 ou mais novo) */
    @PluginMethod
    public void requestTile(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33) {
            JSObject result = new JSObject();
            result.put("supported", false);
            call.resolve(result);
            return;
        }
        StatusBarManager manager = getContext().getSystemService(StatusBarManager.class);
        manager.requestAddTileService(
            new ComponentName(getContext(), LookupTileService.class),
            getContext().getString(R.string.lookup_tile),
            Icon.createWithResource(getContext(), R.drawable.ic_stat_quickverse),
            getContext().getMainExecutor(),
            (code) -> {
                JSObject result = new JSObject();
                result.put("supported", true);
                result.put("code", code);
                call.resolve(result);
            }
        );
    }

    /** Botão flutuante por cima dos outros apps: { enabled, permitted } */
    @PluginMethod
    public void bubbleStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", FloatingLookupService.enabled(getContext()));
        result.put("permitted", FloatingLookupService.permitted(getContext()));
        call.resolve(result);
    }

    /**
     * Liga ou desliga o botão flutuante. Sem a permissão "Sobrepor a outras apps", abre a
     * página do Android onde a pessoa a dá; o botão aparece quando ela volta ao app.
     */
    @PluginMethod
    public void setBubble(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        FloatingLookupService.setEnabled(getContext(), enabled);
        boolean permitted = FloatingLookupService.permitted(getContext());
        if (enabled && !permitted && Build.VERSION.SDK_INT >= 23) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName())));
            } catch (Exception error) {
                Log.w(TAG, "overlay settings", error);
            }
        }
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        result.put("permitted", permitted);
        call.resolve(result);
    }

    /** Voltar ao app de onde veio o texto (o QuickVerse fica em segundo plano) */
    @PluginMethod
    public void backToSource(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }
}
