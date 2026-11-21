package com.quickverse.bible;

import android.content.Intent;
import android.os.Build;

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
 */
@CapacitorPlugin(name = "QVLookup")
public class LookupPlugin extends Plugin {
    private static String pending = null;
    private static String pendingSource = null;
    private static LookupPlugin instance = null;

    @Override
    public void load() {
        instance = this;
    }

    /** Chamado pela MainActivity ao abrir ou ao receber um novo Intent */
    static void handle(Intent intent) {
        if (intent == null) return;
        String text = null;
        String source = null;
        String action = intent.getAction();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && Intent.ACTION_PROCESS_TEXT.equals(action)) {
            CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            text = value != null ? value.toString() : null;
            source = "selection";
        } else if (Intent.ACTION_SEND.equals(action) && "text/plain".equals(intent.getType())) {
            text = intent.getStringExtra(Intent.EXTRA_TEXT);
            source = "share";
        }
        if (text == null || text.trim().isEmpty()) return;
        if (text.length() > 20000) text = text.substring(0, 20000);
        // Não voltar a tratar o mesmo Intent (ex.: ao rodar o ecrã)
        intent.setAction(Intent.ACTION_MAIN);
        pending = text;
        pendingSource = source;
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("text", text);
            data.put("source", source);
            instance.notifyListeners("text", data, true);
        }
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

    /** Voltar ao app de onde veio o texto (o QuickVerse fica em segundo plano) */
    @PluginMethod
    public void backToSource(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }
}
